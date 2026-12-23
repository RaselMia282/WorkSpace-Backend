import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { dashboardController as controller } from "./dashboard.controller";

// Mounted under /organizations after auth(). Figures only cover projects the caller can see.
const router = Router();
const read = requireOrgRole(...orgRoles.read);

router.get("/:organizationId/dashboard", read, controller.getDashboard);
router.get(
  "/:organizationId/projects/:projectId/analytics",
  read,
  controller.getProjectAnalytics,
);
router.get(
  "/:organizationId/reports/projects",
  read,
  controller.getProjectReport,
);

export const dashboardRoutes = router;
