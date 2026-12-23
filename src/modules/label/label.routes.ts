import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { labelController as controller } from "./label.controller";

// Mounted under /organizations after auth().
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const labels = "/:organizationId/labels";
const taskLabels = "/:organizationId/tasks/:taskId/labels";

router.get(labels, read, controller.listLabels);
router.post(labels, read, controller.createLabel);
router.patch(labels + "/:labelId", read, controller.updateLabel);
router.delete(labels + "/:labelId", read, controller.deleteLabel);
router.get(taskLabels, read, controller.listTaskLabels);
router.post(taskLabels, read, controller.attachLabels);
router.delete(taskLabels + "/:labelId", read, controller.detachLabel);

export const labelRoutes = router;
