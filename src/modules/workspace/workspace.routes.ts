import { Router } from "express";
import { workspaceController } from "./workspace.controller";
import { auth } from "../auth/auth.middlewate";

const router = Router();
router.post(
  "/:organizationId/workspaces",
  auth(),
  workspaceController.createWorkspace,
);
export const workspaceRoutes = router;
