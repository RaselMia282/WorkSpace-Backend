import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import { getTaskAccess, withTaskAccess } from "../task/task.access";

const commentSelect = {
  id: true,
  organizationId: true,
  taskId: true,
  userId: true,
  content: true,
  editedAt: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, name: true, email: true, avatarUrl: true } },
} satisfies Prisma.TaskCommentSelect;

const commentNotFound = () =>
  new ApiError(404, "COMMENT_NOT_FOUND", "Comment not found");

const listComments = async (
  userId: string,
  organizationId: string,
  taskId: string,
  query: { page: number; limit: number; sortOrder: "asc" | "desc" },
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  const where: Prisma.TaskCommentWhereInput = {
    organizationId,
    taskId,
    deletedAt: null,
  };
  const [data, total] = await prisma.$transaction([
    prisma.taskComment.findMany({
      where,
      select: commentSelect,
      orderBy: [{ createdAt: query.sortOrder }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.taskComment.count({ where }),
  ]);
  return { data, pagination: buildPagination(query, total) };
};

// Viewers can read discussions; contributing to them needs contributor access.
const addComment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  content: string,
) => {
  const { comment, task, watchers } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task }) => {
      const comment = await tx.taskComment.create({
        data: { organizationId, taskId, userId, content },
        select: commentSelect,
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: "comment.added",
        metadata: { projectId: task.projectId, commentId: comment.id },
      });
      const people = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: { createdById: true, assignees: { select: { userId: true } } },
      });
      return {
        comment,
        task,
        watchers: [
          people.createdById,
          ...people.assignees.map((a) => a.userId),
        ],
      };
    },
  );
  emitToProject(task.projectId, "comment:created", comment);
  await notifyUsers({
    organizationId,
    userIds: watchers,
    actorId: userId,
    type: "TASK_COMMENTED",
    title: `New comment on ${task.title}`,
    message: `${comment.user.name}: ${content.length > 140 ? content.slice(0, 137) + "..." : content}`,
    entityType: "TASK",
    entityId: taskId,
  });
  return comment;
};

const findComment = async (
  tx: Prisma.TransactionClient,
  taskId: string,
  commentId: string,
) => {
  const comment = await tx.taskComment.findFirst({
    where: { id: commentId, taskId, deletedAt: null },
    select: { id: true, userId: true },
  });
  if (!comment) throw commentNotFound();
  return comment;
};

// Only the author edits a comment.
const updateComment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  commentId: string,
  content: string,
) => {
  const { comment, projectId } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "view",
    async (tx, { task }) => {
      const existing = await findComment(tx, taskId, commentId);
      if (existing.userId !== userId) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "You can only edit your own comments",
        );
      }
      const comment = await tx.taskComment.update({
        where: { id: commentId },
        data: { content, editedAt: new Date() },
        select: commentSelect,
      });
      return { comment, projectId: task.projectId };
    },
  );
  emitToProject(projectId, "comment:updated", comment);
  return comment;
};

// Authors, project managers and org admins can delete; the row is kept (soft delete).
const deleteComment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  commentId: string,
) => {
  const projectId = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "view",
    async (tx, { task, access }) => {
      const existing = await findComment(tx, taskId, commentId);
      if (existing.userId !== userId && !access.canManage) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "You can only delete your own comments",
        );
      }
      await tx.taskComment.update({
        where: { id: commentId },
        data: { deletedAt: new Date() },
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: "comment.deleted",
        metadata: { projectId: task.projectId, commentId },
      });
      return task.projectId;
    },
  );
  emitToProject(projectId, "comment:deleted", { taskId, commentId });
  return { id: commentId };
};

export const commentService = {
  listComments,
  addComment,
  updateComment,
  deleteComment,
};
