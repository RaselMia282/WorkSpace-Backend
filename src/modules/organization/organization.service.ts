import { randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import type {
  ICreateOrganization,
  IOrganizationList,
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

export const organizationService = {
  createOrganizationIntoDB,
  getMyOrganizationsFromDB,
  getOrganizationFromDB,
};
