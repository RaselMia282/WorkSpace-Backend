import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { taskController as controller } from "./task.controller";

// Mounted under /organizations after auth(). Project-level rules live in the service.
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const projectTasks = "/:organizationId/projects/:projectId/tasks";
const task = "/:organizationId/tasks/:taskId";

router.post(projectTasks, read, controller.createTask);
router.get(projectTasks, read, controller.listTasks);
router.get(
  "/:organizationId/projects/:projectId/board",
  read,
  controller.getBoard,
);
// Declared before /tasks/:taskId so "my" is not read as a task id.
router.get("/:organizationId/tasks/my", read, controller.getMyTasks);
router.get(task, read, controller.getTask);
router.patch(task, read, controller.updateTask);
router.patch(task + "/move", read, controller.moveTask);
router.delete(task, read, controller.archiveTask);
router.post(task + "/restore", read, controller.restoreTask);
router.get(task + "/subtasks", read, controller.listSubtasks);

export const taskRoutes = router;
