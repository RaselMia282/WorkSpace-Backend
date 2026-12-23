import { createHash, randomBytes } from "node:crypto";
import { Prisma, OrganizationRole } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import {
  orgRoles,
  runOrganizationTransaction,
  withOrganizationAccess,
} from "../organization/organization.access";
import type { IOrganizationList } from "../organization/organization.interface";
import { sendInvitationEmail } from "./organizationInvitation.email";
import { recordActivity } from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import type {
  IAcceptInvitation,
  ISendInvitation,
} from "./organizationInvitation.interface";

const invitationFields = {
  id: true,
  organizationId: true,
  email: true,
  role: true,
  invitedById: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
} satisfies Prisma.OrganizationInvitationSelect;
const lifetime = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const invalidInvitation = () =>
  new ApiError(
    400,
    "INVALID_INVITATION",
    "Invitation is invalid or no longer available",
  );

function checkInvitationRole(actor: OrganizationRole, role: OrganizationRole) {
  if (role === "OWNER" || (role === "ADMIN" && actor !== "OWNER")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only owners can manage admin invitations",
    );
  }
}

async function getOpenInvitation(
  tx: Prisma.TransactionClient,
  organizationId: string,
  invitationId: string,
  actorRole: OrganizationRole,
) {
  const invite = await tx.organizationInvitation.findUnique({
    where: { id: invitationId, organizationId },
  });
  if (!invite)
    throw new ApiError(404, "INVITATION_NOT_FOUND", "Invitation not found");
  if (invite.acceptedAt || invite.revokedAt)
    throw new ApiError(
      409,
      "INVITATION_CLOSED",
      "Invitation was already accepted or revoked",
    );
  checkInvitationRole(actorRole, invite.role);
  return invite;
}

async function ensureInvitable(
  tx: Prisma.TransactionClient,
  organizationId: string,
  email: string,
) {
  const member = await tx.organizationMember.findFirst({
    where: { organizationId, user: { email }, status: { not: "REMOVED" } },
    select: { id: true },
  });
  if (member)
    throw new ApiError(
      409,
      "ALREADY_MEMBER",
      "User already belongs to this organization",
    );
}

// SMTP runs after commit. Only undo the exact token that failed to send.
const deliverInvitation = async (
  invitation: {
    id: string;
    email: string;
    expiresAt: Date;
    organization: { name: string };
  },
  token: string,
  previous?: { tokenHash: string; expiresAt: Date; invitedById: string },
) => {
  try {
    await sendInvitationEmail(
      invitation.email,
      invitation.organization.name,
      token,
      invitation.expiresAt,
    );
  } catch {
    await prisma.organizationInvitation.updateMany({
      where: {
        id: invitation.id,
        tokenHash: hashToken(token),
        acceptedAt: null,
        revokedAt: null,
      },
      data: previous ?? { revokedAt: new Date() },
    });
    throw new ApiError(
      502,
      "INVITATION_DELIVERY_FAILED",
      "Invitation email could not be sent",
    );
  }
};

const sendInvitation = async (
  userId: string,
  organizationId: string,
  payload: ISendInvitation,
) => {
  const token = randomBytes(32).toString("base64url");
  const result = await withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.update,
    async (tx, actor) => {
      checkInvitationRole(actor.role, payload.role);
      await ensureInvitable(tx, organizationId, payload.email);
      const now = new Date();
      await tx.organizationInvitation.updateMany({
        where: {
          organizationId,
          email: payload.email,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { lte: now },
        },
        data: { revokedAt: now },
      });
      return tx.organizationInvitation.create({
        data: {
          organizationId,
          email: payload.email,
          role: payload.role,
          invitedById: userId,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + lifetime),
        },
        select: {
          ...invitationFields,
          organization: { select: { name: true } },
        },
      });
    },
  ).catch((error: unknown) => {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new ApiError(
        409,
        "INVITATION_PENDING",
        "A pending invitation already exists",
      );
    throw error;
  });
  await deliverInvitation(result, token);
  const { organization, ...invitation } = result;
  await afterInvitationSent(userId, invitation, organization.name);
  return invitation;
};

// Audit the invitation and tell an existing account about it in-app.
const afterInvitationSent = async (
  actorId: string,
  invitation: {
    id: string;
    organizationId: string;
    email: string;
    role: OrganizationRole;
  },
  organizationName: string,
) => {
  try {
    await recordActivity(prisma, {
      organizationId: invitation.organizationId,
      actorId,
      entityType: "ORGANIZATION",
      entityId: invitation.organizationId,
      action: "invitation.sent",
      metadata: {
        invitationId: invitation.id,
        email: invitation.email,
        role: invitation.role,
      },
    });
    const invitee = await prisma.user.findUnique({
      where: { email: invitation.email, deletedAt: null },
      select: { id: true },
    });
    if (invitee) {
      await notifyUsers({
        organizationId: invitation.organizationId,
        userIds: [invitee.id],
        actorId,
        type: "MEMBER_INVITED",
        title: "Organization invitation",
        message: `You have been invited to join ${organizationName} as ${invitation.role}. Check your email for the invitation code.`,
        entityType: "ORGANIZATION",
        entityId: invitation.organizationId,
      });
    }
  } catch (error) {
    console.error("Failed to record invitation activity:", error);
  }
};

const listInvitations = (
  userId: string,
  organizationId: string,
  { page, limit }: IOrganizationList,
) =>
  withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.update,
    async (tx) => {
      const where = { organizationId };
      const data = await tx.organizationInvitation.findMany({
        where,
        select: invitationFields,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.organizationInvitation.count({ where });
      return {
        data,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    },
  );

const resendInvitation = async (
  userId: string,
  organizationId: string,
  invitationId: string,
) => {
  const token = randomBytes(32).toString("base64url");
  const { updated, previous } = await withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.update,
    async (tx, actor) => {
      const invite = await getOpenInvitation(
        tx,
        organizationId,
        invitationId,
        actor.role,
      );
      await ensureInvitable(tx, organizationId, invite.email);
      const updated = await tx.organizationInvitation.update({
        where: {
          id: invitationId,
          organizationId,
          acceptedAt: null,
          revokedAt: null,
        },
        data: {
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + lifetime),
          invitedById: userId,
        },
        select: {
          ...invitationFields,
          organization: { select: { name: true } },
        },
      });
      const { tokenHash, expiresAt, invitedById } = invite;
      return { updated, previous: { tokenHash, expiresAt, invitedById } };
    },
  );
  await deliverInvitation(updated, token, previous);
  const { organization, ...invitation } = updated;
  return invitation;
};

const revokeInvitation = (
  userId: string,
  organizationId: string,
  invitationId: string,
) =>
  withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.update,
    async (tx, actor) => {
      await getOpenInvitation(tx, organizationId, invitationId, actor.role);
      return tx.organizationInvitation.update({
        where: {
          id: invitationId,
          organizationId,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
        select: invitationFields,
      });
    },
  );

const acceptInvitation = (userId: string, { token }: IAcceptInvitation) =>
  runOrganizationTransaction(async (tx) => {
    const tokenHash = hashToken(token);
    const invite = await tx.organizationInvitation.findUnique({
      where: {
        tokenHash,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        organization: { deletedAt: null },
      },
      select: invitationFields,
    });
    if (!invite || invite.role === "OWNER") throw invalidInvitation();
    const user = await tx.user.findUnique({
      where: {
        id: userId,
        status: "ACTIVE",
        deletedAt: null,
        emailVerifiedAt: { not: null },
      },
      select: { email: true },
    });
    if (!user || user.email.trim().toLowerCase() !== invite.email)
      throw new ApiError(
        403,
        "INVITATION_EMAIL_MISMATCH",
        "Use the verified account that received this invitation",
      );

    const { organizationId, role, invitedById } = invite;
    const key = { organizationId, userId };
    const existing = await tx.organizationMember.findUnique({
      where: { organizationId_userId: key },
      select: { status: true },
    });
    if (existing && existing.status !== "REMOVED")
      throw new ApiError(
        409,
        "ALREADY_MEMBER",
        "User already belongs to this organization",
      );

    const now = new Date();
    const claimed = await tx.organizationInvitation.updateMany({
      where: {
        id: invite.id,
        tokenHash,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { acceptedAt: now },
    });
    if (claimed.count !== 1) throw invalidInvitation();
    const membership = {
      role,
      invitedById,
      joinedAt: now,
      status: "ACTIVE" as const,
    };
    if (existing)
      return tx.organizationMember.update({
        where: { organizationId_userId: key, status: "REMOVED" },
        data: membership,
      });
    return tx.organizationMember.create({ data: { ...key, ...membership } });
  });

export const organizationInvitationService = {
  sendInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  acceptInvitation,
};
