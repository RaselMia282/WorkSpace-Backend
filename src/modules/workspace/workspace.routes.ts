import { Router } from "express";
import { workspaceController } from "./workspace.controller";
import { auth } from "../auth/auth.middlewate";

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
  workspaceController.updateWorkspace,
);

router.delete(
  "/:organizationId/workspaces/:workspaceId",
  auth(),
  workspaceController.deleteWorkspace,
);


export const workspaceRoutes = router;
