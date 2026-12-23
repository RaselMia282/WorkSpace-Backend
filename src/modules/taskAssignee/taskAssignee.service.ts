import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import { recordActivity } from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import {
  assertAssignable,
  getTaskAccess,
  withTaskAccess,
} from "../task/task.access";

const assigneeSelect = {
  userId: true,
  assignedById: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true, avatarUrl: true } },
} as const;

const listAssignees = async (
  userId: string,
  organizationId: string,
  taskId: string,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  return prisma.taskAssignee.findMany({
    where: { taskId, organizationId },
    select: assigneeSelect,
    orderBy: { createdAt: "asc" },
  });
};

// Adds assignees; users who are already assigned are skipped.
const assignUsers = async (
  userId: string,
  organizationId: string,
  taskId: string,
  userIds: string[],
) => {
  const { added, task, assignees } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task }) => {
      const valid = await assertAssignable(
        tx,
        organizationId,
        task.projectId,
        userIds,
      );
      const existing = await tx.taskAssignee.findMany({
        where: { taskId, userId: { in: valid } },
        select: { userId: true },
      });
      const already = new Set(existing.map((row) => row.userId));
      const added = valid.filter((id) => !already.has(id));
      if (added.length) {
        await tx.taskAssignee.createMany({
          data: added.map((assigneeId) => ({
            organizationId,
            taskId,
            userId: assigneeId,
            assignedById: userId,
          })),
          skipDuplicates: true,
        });
        await recordActivity(tx, {
          organizationId,
          actorId: userId,
          entityType: "TASK",
          entityId: taskId,
          action: "task.assigned",
          metadata: { projectId: task.projectId, userIds: added },
        });
      }
      const assignees = await tx.taskAssignee.findMany({
        where: { taskId },
        select: assigneeSelect,
        orderBy: { createdAt: "asc" },
      });
      return { added, task, assignees };
    },
  );

  if (added.length) {
    emitToProject(task.projectId, "task:assignees", { taskId, assignees });
    await notifyUsers({
      organizationId,
      userIds: added,
      actorId: userId,
      type: "TASK_ASSIGNED",
      title: "New task assigned",
      message: `You were assigned to "${task.title}"`,
      entityType: "TASK",
      entityId: taskId,
    });
  }
  return { added, assignees };
};

const unassignUser = async (
  userId: string,
  organizationId: string,
  taskId: string,
  assigneeId: string,
) => {
  const { task, assignees } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task }) => {
      const { count } = await tx.taskAssignee.deleteMany({
        where: { taskId, organizationId, userId: assigneeId },
      });
      if (!count) {
        throw new ApiError(
          404,
          "ASSIGNEE_NOT_FOUND",
          "User is not assigned to this task",
        );
      }
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: "task.unassigned",
        metadata: { projectId: task.projectId, userId: assigneeId },
      });
      const assignees = await tx.taskAssignee.findMany({
        where: { taskId },
        select: assigneeSelect,
        orderBy: { createdAt: "asc" },
      });
      return { task, assignees };
    },
  );
  emitToProject(task.projectId, "task:assignees", { taskId, assignees });
  return { removed: assigneeId, assignees };
};

export const taskAssigneeService = { listAssignees, assignUsers, unassignUser };
