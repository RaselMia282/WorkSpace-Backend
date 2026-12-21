import { Router } from "express";
import { workspaceController } from "./workspace.controller";
import { auth } from "../auth/auth.middlewate";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { OrganizationRole } from "../../generated/prisma/enums";

const router = Router();
router.post(
  "/:organizationId/workspaces",
  auth(),

  workspaceController.createWorkspace,
);
router.get(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  workspaceController.getSingleWorkspaceById,
);

router.get(
  "/:organizationId/workspaces",
  auth(),
  workspaceController.getAllWorkspace,
);

router.patch(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  requireOrgRole(OrganizationRole.ADMIN, OrganizationRole.OWNER),
  workspaceController.updateWorkspace,
);

router.delete(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  requireOrgRole(OrganizationRole.ADMIN, OrganizationRole.OWNER),
  workspaceController.deleteWorkspace,
);

export const workspaceRoutes = router;
