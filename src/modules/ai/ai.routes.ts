import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { aiController as controller } from "./ai.controller";

// Mounted under /organizations after auth(). Project permissions are checked in the service.
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const ai = "/:organizationId/ai";

router.post(ai + "/task-description", read, controller.generateTaskDescription);
router.post(
  ai + "/project-breakdown",
  read,
  controller.generateProjectBreakdown,
);
router.post(
  ai + "/project-breakdown/apply",
  read,
  controller.applyProjectBreakdown,
);
router.get(ai + "/generations", read, controller.listMyGenerations);
router.get(ai + "/generations/:generationId", read, controller.getGeneration);

export const aiRoutes = router;
