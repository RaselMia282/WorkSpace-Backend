import { NextFunction, Request, Response } from "express";
import { MembershipStatus, OrganizationRole } from "../../generated/prisma/enums";
import { catchAsync } from "../../utils/catchAsync";
import { prisma } from "../../lib/prisma";

export const requireOrgRole = (...allowedRoles: OrganizationRole[]) =>
  catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    const { organizationId } = req.params;

    if (!userId) {
      throw new Error("Unauthorized: User not authenticated");
    }

    if (!organizationId || typeof organizationId !== "string") {
      throw new Error("Organization ID is required");
    }

    const membership = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!membership || membership.status !== MembershipStatus.ACTIVE) {
      throw new Error(
        "Forbidden: You are not an active member of this organization",
      );
    }

    if (!allowedRoles.includes(membership.role)) {
      throw new Error("Forbidden: You do not have permission for this action");
    }

    next();
  });
