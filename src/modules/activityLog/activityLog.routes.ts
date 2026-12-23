import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { activityLogController } from "./activityLog.controller";

// Mounted under /organizations after auth(). The full audit trail is for owners and admins.
const router = Router();
router.get(
  "/:organizationId/activity-logs",
  requireOrgRole(...orgRoles.update),
  activityLogController.listOrganizationActivity,
);

export const activityLogRoutes = router;
