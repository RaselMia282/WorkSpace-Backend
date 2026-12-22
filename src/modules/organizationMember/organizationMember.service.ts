import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/apiError";
import {
  orgRoles,
  withOrganizationAccess,
} from "../organization/organization.access";
import type { IOrganizationList } from "../organization/organization.interface";
import type {
  IChangeRole,
  IChangeStatus,
} from "./organizationMember.interface";

const memberSelect = {
  id: true,
  organizationId: true,
  userId: true,
  role: true,
  status: true,
  invitedById: true,
  joinedAt: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, name: true, email: true, avatarUrl: true } },
} satisfies Prisma.OrganizationMemberSelect;

const memberNotFound = () =>
  new ApiError(404, "MEMBER_NOT_FOUND", "Member not found");
const ownerProtected = () =>
  new ApiError(
    409,
    "OWNER_PROTECTED",
    "Transfer ownership before changing the owner",
  );

const listMembers = (
  userId: string,
  organizationId: string,
  { page, limit }: IOrganizationList,
) =>
  withOrganizationAccess(userId, organizationId, orgRoles.read, async (tx) => {
    const where: Prisma.OrganizationMemberWhereInput = {
      organizationId,
      status: { not: "REMOVED" },
    };
    const data = await tx.organizationMember.findMany({
      where,
      select: memberSelect,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const total = await tx.organizationMember.count({ where });
    return {
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  });

const getMember = (userId: string, organizationId: string, memberId: string) =>
  withOrganizationAccess(userId, organizationId, orgRoles.read, async (tx) => {
    const member = await tx.organizationMember.findUnique({
      where: { id: memberId, organizationId, status: { not: "REMOVED" } },
      select: memberSelect,
    });
    if (!member) throw memberNotFound();
    return member;
  });

const updateMember = (
  userId: string,
  organizationId: string,
  memberId: string,
  change: IChangeRole | IChangeStatus | { status: "REMOVED" },
) =>
  withOrganizationAccess(
    userId,
    organizationId,
    "role" in change ? orgRoles.ownerOnly : orgRoles.update,
    async (tx, actor) => {
      const target = await tx.organizationMember.findUnique({
        where: { id: memberId, organizationId, status: { not: "REMOVED" } },
        select: { role: true },
      });
      if (!target) throw memberNotFound();
      if (target.role === "OWNER") throw ownerProtected();
      if (actor.role === "ADMIN" && target.role !== "MEMBER") {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Admins can only manage regular members",
        );
      }
      return tx.organizationMember.update({
        where: { id: memberId, organizationId },
        data: change,
        select: memberSelect,
      });
    },
  );

const leaveOrganization = (userId: string, organizationId: string) =>
  withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.read,
    async (tx, actor) => {
      if (actor.role === "OWNER") {
        const anotherOwner = await tx.organizationMember.findFirst({
          where: {
            organizationId,
            role: "OWNER",
            status: "ACTIVE",
            userId: { not: userId },
            user: { status: "ACTIVE", deletedAt: null },
          },
          select: { id: true },
        });
        if (!anotherOwner) throw ownerProtected();
      }
      return tx.organizationMember.update({
        where: { id: actor.id, organizationId },
        data: { status: "REMOVED" },
        select: memberSelect,
      });
    },
  );

export const organizationMemberService = {
  listMembers,
  getMember,
  updateMember,
  leaveOrganization,
};
