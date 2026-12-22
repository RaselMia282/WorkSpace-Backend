import type { RequestHandler } from "express";
import type { OrganizationRole } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import { assertOrgRole } from "../organization/organization.access";
import { organizationParamsSchema } from "../organization/organization.validation";

export const requireOrgRole =
  (...allowedRoles: OrganizationRole[]): RequestHandler =>
  async (req, _res, next) => {
    if (!req.user) {
      throw new ApiError(401, "UNAUTHORIZED", "User not authenticated");
    }

    const { organizationId } = organizationParamsSchema.parse({
      organizationId: req.params.organizationId,
    });
    await assertOrgRole(prisma, req.user.id, organizationId, allowedRoles);
    next();
  };
