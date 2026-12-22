import type { Prisma } from "../../generated/prisma/client";
import {
  MembershipStatus,
  OrganizationRole,
} from "../../generated/prisma/enums";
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
    select: { role: true },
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
};
