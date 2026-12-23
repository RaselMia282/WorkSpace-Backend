import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { registerRoomAuthorizer, rooms } from "../../lib/socket";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { getProjectAccess } from "./project.access";
import { projectController as controller } from "./project.controller";
import { projectParamsSchema } from "./project.validation";

// Mounted under /organizations after auth(). requireOrgRole checks active membership;
// the service applies the project-level policy (see project.access.ts).
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const workspaceProjects = "/:organizationId/workspaces/:workspaceId/projects";
const projects = "/:organizationId/projects";
const project = projects + "/:projectId";

router.post(
  workspaceProjects,
  requireOrgRole(...orgRoles.update),
  controller.createProject,
);
router.get(workspaceProjects, read, controller.listWorkspaceProjects);
router.get(projects, read, controller.listProjects);
router.get(project, read, controller.getProject);
router.patch(project, read, controller.updateProject);
router.delete(project, read, controller.archiveProject);
router.post(project + "/restore", read, controller.restoreProject);
router.get(project + "/activity", read, controller.getProjectActivity);

export const projectRoutes = router;

// Live task/comment updates: a socket may join project:<id> when it can view the project.
registerRoomAuthorizer("project:join", async (userId, payload) => {
  const parsed = projectParamsSchema.safeParse(payload);
  if (!parsed.success) return null;
  const access = await getProjectAccess(
    prisma,
    userId,
    parsed.data.organizationId,
    parsed.data.projectId,
  ).catch(() => null);
  return access ? rooms.project(access.projectId) : null;
});
