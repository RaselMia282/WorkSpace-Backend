import { randomUUID } from "node:crypto";
import { Prisma, OrganizationRole } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import type {
  ICreateOrganization,
  IOrganizationList,
  ITransferOwner,
  IUpdateOrganization,
} from "./organization.interface";

const visibleTo = (userId: string): Prisma.OrganizationWhereInput => ({
  deletedAt: null,
  members: { some: { userId, status: "ACTIVE" } },
});

const notFound = () => new ApiError(404, "NOT_FOUND", "Organization not found");

const slugFromName = (name: string) => {
  const slug = name
    .normalize("NFC")
    .toLowerCase()
    .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)
    ?.join("-");
  return slug || `org-${randomUUID()}`;
};

const handleWriteError = (error: unknown): never => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      throw new ApiError(
        409,
        "SLUG_TAKEN",
        "Organization slug is already in use",
      );
    }
    if (error.code === "P2034" || error.code === "P2025") {
      throw new ApiError(409, "CONFLICT", "Organization changed, please retry");
    }
  }
  throw error;
};

const createOrganizationIntoDB = async (
  userId: string,
  payload: ICreateOrganization,
) => {
  // Prisma runs the organization and its nested owner insert in one transaction.
  return prisma.organization
    .create({
      data: {
        name: payload.name,
        slug: payload.slug ?? slugFromName(payload.name),
        description: payload.description,
        logoUrl: payload.logoUrl,
        createdById: userId,
        members: {
          create: {
            userId,
            role: "OWNER",
            status: "ACTIVE",
            joinedAt: new Date(),
          },
        },
      },
    })
    .catch(handleWriteError);
};

const getMyOrganizationsFromDB = async (
  userId: string,
  { page, limit }: IOrganizationList,
) => {
  const where = visibleTo(userId);
  const [data, total] = await prisma.$transaction(
    [
      prisma.organization.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
      prisma.organization.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const getOrganizationFromDB = async (
  userId: string,
  organizationId: string,
) => {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, ...visibleTo(userId) },
  });
  if (!organization) throw notFound();
  return organization;
};

// Keep the caller's role check and every dependent write in the same transaction.
const withOrganizationAccess = <T>(
  userId: string,
  organizationId: string,
  roles: OrganizationRole[],
  write: (tx: Prisma.TransactionClient) => Promise<T>,
) =>
  prisma
    .$transaction(
      async (tx) => {
        const membership = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: { organizationId, userId },
            status: "ACTIVE",
            organization: { deletedAt: null },
          },
          select: { role: true },
        });
        if (!membership) throw notFound();
        if (!roles.includes(membership.role)) {
          throw new ApiError(
            403,
            "FORBIDDEN",
            "Insufficient organization permissions",
          );
        }
        return write(tx);
      },
      { isolationLevel: "Serializable" },
    )
    .catch(handleWriteError);

const updateOrganizationIntoDB = (
  userId: string,
  organizationId: string,
  payload: IUpdateOrganization,
) =>
  withOrganizationAccess(userId, organizationId, ["OWNER", "ADMIN"], (tx) =>
    tx.organization.update({
      where: { id: organizationId },
      data: {
        name: payload.name,
        slug: payload.slug,
        description: payload.description,
        logoUrl: payload.logoUrl,
      },
    }),
  );

const deleteOrganizationFromDB = (userId: string, organizationId: string) =>
  withOrganizationAccess(userId, organizationId, ["OWNER"], (tx) =>
    tx.organization.update({
      where: { id: organizationId },
      data: { deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    }),
  );

const transferOwnershipIntoDB = (
  userId: string,
  organizationId: string,
  { newOwnerId }: ITransferOwner,
) =>
  withOrganizationAccess(userId, organizationId, ["OWNER"], async (tx) => {
    const target = await tx.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId: newOwnerId },
        status: "ACTIVE",
        user: { status: "ACTIVE", deletedAt: null },
      },
      select: { id: true, role: true },
    });
    if (!target || target.role === "OWNER") {
      throw new ApiError(
        400,
        "INVALID_NEW_OWNER",
        "Choose another active member of this organization",
      );
    }

    await tx.organizationMember.update({
      where: { id: target.id, organizationId },
      data: { role: "OWNER" },
    });
    await tx.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId } },
      data: { role: "ADMIN" },
    });
    return { organizationId, newOwnerId };
  });

export const organizationService = {
  createOrganizationIntoDB,
  getMyOrganizationsFromDB,
  getOrganizationFromDB,
  updateOrganizationIntoDB,
  deleteOrganizationFromDB,
  transferOwnershipIntoDB,
};
