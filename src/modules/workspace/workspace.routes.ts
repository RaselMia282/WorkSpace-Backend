import { Router } from "express";
import { workspaceController } from "./workspace.controller";
import { auth } from "../auth/auth.middlewate";

import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";

const router = Router();
router.post(
  "/:organizationId/workspaces",
  auth(),
  requireOrgRole(...orgRoles.update),
  workspaceController.createWorkspace,
);
router.get(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  requireOrgRole(...orgRoles.read),
  workspaceController.getSingleWorkspaceById,
);

router.get(
  "/:organizationId/workspaces",
  auth(),
  requireOrgRole(...orgRoles.read),
  workspaceController.getAllWorkspace,
);

router.patch(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  requireOrgRole(...orgRoles.update),
  workspaceController.updateWorkspace,
);

router.delete(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  requireOrgRole(...orgRoles.update),
  workspaceController.deleteWorkspace,
);

export const workspaceRoutes = router;
