import { Prisma } from "../../generated/prisma/client";
import {
  MembershipStatus,
  OrganizationRole,
} from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";

export const orgRoles = {
  read: [
    OrganizationRole.OWNER,
    OrganizationRole.ADMIN,
    OrganizationRole.MEMBER,
  ],
  update: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  ownerOnly: [OrganizationRole.OWNER],
} as const;

// Use the same policy at the route boundary and inside write transactions.
export const assertOrgRole = async (
  db: Pick<Prisma.TransactionClient, "organizationMember">,
  userId: string,
  organizationId: string,
  allowedRoles: readonly OrganizationRole[],
) => {
  const membership = await db.organizationMember.findUnique({
    where: {
      organizationId_userId: { organizationId, userId },
      status: MembershipStatus.ACTIVE,
      organization: { deletedAt: null },
    },
    select: { id: true, role: true },
  });

  if (!membership) {
    throw new ApiError(404, "NOT_FOUND", "Organization not found");
  }
  if (!allowedRoles.includes(membership.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Insufficient organization permissions",
    );
  }
  return membership;
};

export const runOrganizationTransaction = async <T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
) => {
  try {
    return await prisma.$transaction(operation, {
      isolationLevel: "Serializable",
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2025")
    ) {
      throw new ApiError(409, "CONFLICT", "Organization changed, please retry");
    }
    throw error;
  }
};

// Recheck the caller's membership in the same snapshot as the protected operation.
export const withOrganizationAccess = <T>(
  userId: string,
  organizationId: string,
  roles: readonly OrganizationRole[],
  operation: (
    tx: Prisma.TransactionClient,
    actor: { id: string; role: OrganizationRole },
  ) => Promise<T>,
) =>
  runOrganizationTransaction(async (tx) => {
    const actor = await assertOrgRole(tx, userId, organizationId, roles);
    return operation(tx, actor);
  });
