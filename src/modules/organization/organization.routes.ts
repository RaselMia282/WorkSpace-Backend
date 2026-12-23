import { Router } from "express";
import { auth } from "../auth/auth.middlewate";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "./organization.access";
import { organizationMemberRoutes } from "../organizationMember/organizationMember.routes";
import { organizationInvitationRoutes } from "../organizationInvitation/organizationInvitation.routes";
import { organizationController } from "./organization.controller";
import { activityLogRoutes } from "../activityLog/activityLog.routes";
import { projectRoutes } from "../project/project.routes";
import { projectMemberRoutes } from "../projectMember/projectMember.routes";
import { milestoneRoutes } from "../milestone/milestone.routes";
import { taskRoutes } from "../task/task.routes";
import { taskAssigneeRoutes } from "../taskAssignee/taskAssignee.routes";
import { commentRoutes } from "../comment/comment.routes";
import { labelRoutes } from "../label/label.routes";
import { attachmentRoutes } from "../attachment/attachment.routes";
import { aiRoutes } from "../ai/ai.routes";
import { dashboardRoutes } from "../dashboard/dashboard.routes";

const router = Router();
router.use(auth());
router.use(organizationMemberRoutes);
router.use(organizationInvitationRoutes);
router.use(activityLogRoutes);
router.use(projectRoutes);
router.use(projectMemberRoutes);
router.use(milestoneRoutes);
router.use(taskRoutes);
router.use(taskAssigneeRoutes);
router.use(commentRoutes);
router.use(labelRoutes);
router.use(attachmentRoutes);
router.use(aiRoutes);
router.use(dashboardRoutes);
router.post("/", organizationController.createOrganization);
router.get("/", organizationController.getMyOrganizations);
router.get(
  "/:organizationId",
  requireOrgRole(...orgRoles.read),
  organizationController.getOrganization,
);
router.patch(
  "/:organizationId",
  requireOrgRole(...orgRoles.update),
  organizationController.updateOrganization,
);
router.delete(
  "/:organizationId",
  requireOrgRole(...orgRoles.ownerOnly),
  organizationController.deleteOrganization,
);
router.post(
  "/:organizationId/transfer-owner",
  requireOrgRole(...orgRoles.ownerOnly),
  organizationController.transferOwnership,
);

export const organizationRoutes = router;
