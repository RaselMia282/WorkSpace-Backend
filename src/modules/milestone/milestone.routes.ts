import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { milestoneController as controller } from "./milestone.controller";

// Mounted under /organizations after auth(). Project managers and org admins write.
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const milestones = "/:organizationId/projects/:projectId/milestones";
const milestone = milestones + "/:milestoneId";

router.get(milestones, read, controller.listMilestones);
router.post(milestones, read, controller.createMilestone);
router.get(milestone, read, controller.getMilestone);
router.patch(milestone, read, controller.updateMilestone);
router.delete(milestone, read, controller.deleteMilestone);

export const milestoneRoutes = router;
