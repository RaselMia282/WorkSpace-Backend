import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import {
  assertProjectPermission,
  getProjectAccess,
  type IProjectAccess,
  type ProjectPermission,
} from "../project/project.access";

export interface ITaskRef {
  id: string;
  organizationId: string;
  projectId: string;
  parentTaskId: string | null;
  title: string;
  status: Prisma.TaskGetPayload<{ select: { status: true } }>["status"];
  createdById: string;
  archivedAt: Date | null;
}

const taskRefSelect = {
  id: true,
  organizationId: true,
  projectId: true,
  parentTaskId: true,
  title: true,
  status: true,
  createdById: true,
  archivedAt: true,
} satisfies Prisma.TaskSelect;

export const taskNotFound = () =>
  new ApiError(404, "TASK_NOT_FOUND", "Task not found");

// Resolve a task inside the organization, then apply its project's access policy.
export const getTaskAccess = async (
  db: Prisma.TransactionClient | typeof prisma,
  userId: string,
  organizationId: string,
  taskId: string,
) => {
  const task = await db.task.findFirst({
    where: { id: taskId, organizationId },
    select: taskRefSelect,
  });
  if (!task) throw taskNotFound();
  // A task in a project the user cannot see does not exist for them.
  const access = await getProjectAccess(
    db,
    userId,
    organizationId,
    task.projectId,
  ).catch((error: unknown) => {
    if (error instanceof ApiError && error.code === "PROJECT_NOT_FOUND")
      throw taskNotFound();
    throw error;
  });
  return { task: task as ITaskRef, access };
};

export const assertTaskWritable = (task: ITaskRef) => {
  if (task.archivedAt) {
    throw new ApiError(
      409,
      "TASK_ARCHIVED",
      "Task is archived. Restore it before making changes",
    );
  }
};

export const withTaskAccess = <T>(
  userId: string,
  organizationId: string,
  taskId: string,
  permission: ProjectPermission,
  operation: (
    tx: Prisma.TransactionClient,
    context: { task: ITaskRef; access: IProjectAccess },
  ) => Promise<T>,
  { allowArchivedTask = false } = {},
) =>
  prisma.$transaction(async (tx) => {
    const context = await getTaskAccess(tx, userId, organizationId, taskId);
    assertProjectPermission(context.access, permission);
    if (permission !== "view" && !allowArchivedTask)
      assertTaskWritable(context.task);
    return operation(tx, context);
  });

/**
 * PRD 7.4: assignees must have access to the project and belong to the same
 * organization. Only project MANAGER/MEMBER (not VIEWER) can be assigned.
 */
export const assertAssignable = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  projectId: string,
  userIds: string[],
) => {
  const unique = [...new Set(userIds)];
  if (!unique.length) return unique;
  const allowed = await tx.projectMember.findMany({
    where: {
      projectId,
      organizationId,
      userId: { in: unique },
      role: { in: ["MANAGER", "MEMBER"] },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        memberships: { some: { organizationId, status: "ACTIVE" } },
      },
    },
    select: { userId: true },
  });
  const allowedIds = new Set(allowed.map(({ userId }) => userId));
  const invalid = unique.filter((id) => !allowedIds.has(id));
  if (invalid.length) {
    throw new ApiError(
      400,
      "INVALID_ASSIGNEE",
      `These users cannot be assigned (they must be project managers or members): ${invalid.join(", ")}`,
    );
  }
  return unique;
};

// Serialize position changes within a project so concurrent moves keep a clean order.
export const lockProject = (tx: Prisma.TransactionClient, projectId: string) =>
  tx.$queryRaw`SELECT 1 FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;
