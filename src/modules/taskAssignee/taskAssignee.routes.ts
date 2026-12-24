import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { taskAssigneeController as controller } from "./taskAssignee.controller";

// Mounted under /organizations after auth().
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const assignees = "/:organizationId/tasks/:taskId/assignees";

router.get(assignees, read, controller.listAssignees);
router.post(assignees, read, controller.assignUsers);
router.delete(assignees + "/:userId", read, controller.unassignUser);

export const taskAssigneeRoutes = router;
