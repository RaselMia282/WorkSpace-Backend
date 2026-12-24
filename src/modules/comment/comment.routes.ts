import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { commentController as controller } from "./comment.controller";

// Mounted under /organizations after auth().
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const comments = "/:organizationId/tasks/:taskId/comments";

router.get(comments, read, controller.listComments);
router.post(comments, read, controller.addComment);
router.patch(comments + "/:commentId", read, controller.updateComment);
router.delete(comments + "/:commentId", read, controller.deleteComment);

export const commentRoutes = router;
