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

export const workspaceRoutes = router;
