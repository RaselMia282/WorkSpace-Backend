import { Prisma } from "../../generated/prisma/client";
import type { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import {
  buildPagination,
  type IPagination,
  toSkipTake,
} from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import { assertOrgRole, orgRoles } from "../organization/organization.access";
import {
  getProjectAccess,
  permissionsOf,
  visibleProjectsWhere,
  withProjectAccess,
} from "../project/project.access";
import {
  assertAssignable,
  getTaskAccess,
  lockProject,
  type ITaskRef,
  withTaskAccess,
} from "./task.access";
import { assertLabelsInOrganization } from "../label/label.service";
import { STATUS_TRANSITIONS, TASK_STATUSES } from "./task.constants";
import type {
  IBoardQuery,
  ICreateTask,
  IMoveTask,
  IMyTasksQuery,
  ITaskList,
  IUpdateTask,
} from "./task.interface";

const userSummary = {
  select: { id: true, name: true, email: true, avatarUrl: true },
} as const;

export const taskSelect = {
  id: true,
  organizationId: true,
  projectId: true,
  milestoneId: true,
  parentTaskId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  position: true,
  startDate: true,
  dueDate: true,
  createdById: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
  createdBy: userSummary,
  milestone: { select: { id: true, name: true, status: true } },
  assignees: {
    select: { userId: true, createdAt: true, user: userSummary },
    orderBy: { createdAt: "asc" },
  },
  labels: {
    select: { label: { select: { id: true, name: true, color: true } } },
  },
  _count: {
    select: {
      subtasks: { where: { archivedAt: null } },
      comments: { where: { deletedAt: null } },
      attachments: true,
    },
  },
} satisfies Prisma.TaskSelect;

type TaskRecord = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

// Flatten the join rows: assignees: [{ id, name, ..., assignedAt }], labels: [{ id, name, color }].
export const formatTask = (task: TaskRecord) => ({
  ...task,
  assignees: task.assignees.map(({ user, createdAt }) => ({
    ...user,
    assignedAt: createdAt,
  })),
  labels: task.labels.map(({ label }) => label),
});

const loadTask = async (
  db: Prisma.TransactionClient | typeof prisma,
  taskId: string,
) =>
  formatTask(
    await db.task.findUniqueOrThrow({
      where: { id: taskId },
      select: taskSelect,
    }),
  );

const invalidTransition = (from: TaskStatus, to: TaskStatus) =>
  new ApiError(
    409,
    "INVALID_STATUS_TRANSITION",
    `Cannot move a task from ${from} to ${to}. Allowed: ${STATUS_TRANSITIONS[from].join(", ")}`,
  );

// PRD 7.4: validate status changes and keep completedAt in step with DONE.
const validateStatusChange = async (
  tx: Prisma.TransactionClient,
  task: ITaskRef,
  to: TaskStatus,
) => {
  if (to === task.status) return {};
  if (!STATUS_TRANSITIONS[task.status].includes(to))
    throw invalidTransition(task.status, to);
  if (to === "DONE") {
    const openSubtasks = await tx.task.count({
      where: {
        parentTaskId: task.id,
        archivedAt: null,
        status: { not: "DONE" },
      },
    });
    if (openSubtasks) {
      throw new ApiError(
        409,
        "SUBTASKS_INCOMPLETE",
        `Complete the ${openSubtasks} open subtask(s) before marking this task DONE`,
      );
    }
    return { completedAt: new Date() };
  }
  return task.status === "DONE" ? { completedAt: null } : {};
};

const validateMilestone = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  projectId: string,
  milestoneId: string | null | undefined,
) => {
  if (!milestoneId) return;
  const milestone = await tx.milestone.findFirst({
    where: { id: milestoneId, organizationId, projectId },
    select: { id: true },
  });
  if (!milestone) {
    throw new ApiError(
      400,
      "INVALID_MILESTONE",
      "Milestone does not belong to this project",
    );
  }
};

// Subtasks are one level deep, which also rules out cycles.
const validateParent = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  projectId: string,
  parentTaskId: string | null | undefined,
  taskId?: string,
) => {
  if (!parentTaskId) return;
  if (parentTaskId === taskId) {
    throw new ApiError(
      400,
      "INVALID_PARENT_TASK",
      "A task cannot be its own parent",
    );
  }
  const parent = await tx.task.findFirst({
    where: { id: parentTaskId, organizationId, projectId, archivedAt: null },
    select: { parentTaskId: true },
  });
  if (!parent) {
    throw new ApiError(
      400,
      "INVALID_PARENT_TASK",
      "Parent task must be an active task of this project",
    );
  }
  if (parent.parentTaskId) {
    throw new ApiError(
      400,
      "INVALID_PARENT_TASK",
      "Subtasks cannot have their own subtasks",
    );
  }
  if (taskId) {
    const children = await tx.task.count({
      where: { parentTaskId: taskId, archivedAt: null },
    });
    if (children) {
      throw new ApiError(
        400,
        "INVALID_PARENT_TASK",
        "A task with subtasks cannot become a subtask",
      );
    }
  }
};

const nextPosition = async (
  tx: Prisma.TransactionClient,
  projectId: string,
  status: TaskStatus,
  parentTaskId: string | null,
) => {
  const last = await tx.task.aggregate({
    where: { projectId, status, parentTaskId, archivedAt: null },
    _max: { position: true },
  });
  return last._max.position === null ? 0 : last._max.position + 1;
};

const watchersOf = async (
  db: Prisma.TransactionClient | typeof prisma,
  taskId: string,
) => {
  const task = await db.task.findUniqueOrThrow({
    where: { id: taskId },
    select: { createdById: true, assignees: { select: { userId: true } } },
  });
  return [task.createdById, ...task.assignees.map(({ userId }) => userId)];
};

const createTask = async (
  userId: string,
  organizationId: string,
  projectId: string,
  payload: ICreateTask,
) => {
  const { assigneeIds = [], labelIds = [], ...fields } = payload;
  const { task, assigned } = await withProjectAccess(
    userId,
    organizationId,
    projectId,
    "contribute",
    async (tx) => {
      await lockProject(tx, projectId);
      await validateMilestone(
        tx,
        organizationId,
        projectId,
        fields.milestoneId,
      );
      await validateParent(tx, organizationId, projectId, fields.parentTaskId);
      const assigned = await assertAssignable(
        tx,
        organizationId,
        projectId,
        assigneeIds,
      );
      const labels = await assertLabelsInOrganization(
        tx,
        organizationId,
        labelIds,
      );
      const status = fields.status ?? "TODO";
      const created = await tx.task.create({
        data: {
          ...fields,
          organizationId,
          projectId,
          status,
          position: await nextPosition(
            tx,
            projectId,
            status,
            fields.parentTaskId ?? null,
          ),
          completedAt: status === "DONE" ? new Date() : null,
          createdById: userId,
          assignees: {
            create: assigned.map((assigneeId) => ({
              userId: assigneeId,
              assignedById: userId,
            })),
          },
          labels: { create: labels.map((labelId) => ({ labelId })) },
        },
        select: { id: true },
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: created.id,
        action: "task.created",
        metadata: {
          projectId,
          title: fields.title,
          status,
          assigneeIds: assigned,
        },
      });
      return { task: await loadTask(tx, created.id), assigned };
    },
  );

  emitToProject(projectId, "task:created", task);
  await notifyUsers({
    organizationId,
    userIds: assigned,
    actorId: userId,
    type: "TASK_ASSIGNED",
    title: "New task assigned",
    message: `You were assigned to "${task.title}"`,
    entityType: "TASK",
    entityId: task.id,
  });
  return task;
};

const buildTaskWhere = (
  userId: string,
  query: Partial<ITaskList> & { includeArchived?: boolean },
): Prisma.TaskWhereInput[] => {
  const now = new Date();
  return [
    query.includeArchived ? {} : { archivedAt: null },
    query.status ? { status: { in: query.status } } : {},
    query.priority ? { priority: { in: query.priority } } : {},
    query.milestoneId ? { milestoneId: query.milestoneId } : {},
    query.parentTaskId ? { parentTaskId: query.parentTaskId } : {},
    query.topLevel ? { parentTaskId: null } : {},
    query.assigneeId
      ? {
          assignees: {
            some: {
              userId: query.assigneeId === "me" ? userId : query.assigneeId,
            },
          },
        }
      : {},
    query.labelId ? { labels: { some: { labelId: query.labelId } } } : {},
    query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {},
    query.dueFrom || query.dueTo
      ? { dueDate: { gte: query.dueFrom, lte: query.dueTo } }
      : {},
    query.overdue ? { dueDate: { lt: now }, status: { not: "DONE" } } : {},
  ];
};

const listTasks = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: ITaskList,
) => {
  await getProjectAccess(prisma, userId, organizationId, projectId);
  const where: Prisma.TaskWhereInput = {
    AND: [{ organizationId, projectId }, ...buildTaskWhere(userId, query)],
  };
  // Postgres orders enums by declaration: LOW < MEDIUM < HIGH < URGENT.
  const orderBy: Prisma.TaskOrderByWithRelationInput[] =
    query.sortBy === "priority"
      ? [{ priority: query.sortOrder }, { position: "asc" }]
      : query.sortBy === "dueDate"
        ? [{ dueDate: { sort: query.sortOrder, nulls: "last" } }, { id: "asc" }]
        : query.sortBy === "position"
          ? [
              { status: "asc" },
              { position: query.sortOrder },
              { createdAt: "asc" },
            ]
          : [{ [query.sortBy]: query.sortOrder }, { id: "asc" }];
  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      select: taskSelect,
      orderBy,
      ...toSkipTake(query),
    }),
    prisma.task.count({ where }),
  ]);
  return {
    data: tasks.map(formatTask),
    pagination: buildPagination(query, total),
  };
};

const BOARD_COLUMN_LIMIT = 200;

// Kanban board: one column per status, top-level tasks ordered by position.
const getBoard = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: IBoardQuery,
) => {
  const access = await getProjectAccess(
    prisma,
    userId,
    organizationId,
    projectId,
  );
  const filters = buildTaskWhere(userId, query);
  const columns = await prisma.$transaction(
    TASK_STATUSES.map((status) =>
      prisma.task.findMany({
        where: {
          AND: [
            { organizationId, projectId, status, parentTaskId: null },
            ...filters,
          ],
        },
        select: taskSelect,
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        take: BOARD_COLUMN_LIMIT,
      }),
    ),
  );
  return {
    project: {
      id: access.projectId,
      name: access.projectName,
      projectKey: access.projectKey,
    },
    permissions: permissionsOf(access),
    columns: TASK_STATUSES.map((status, index) => ({
      status,
      count: columns[index].length,
      tasks: columns[index].map(formatTask),
    })),
  };
};

const getTask = async (
  userId: string,
  organizationId: string,
  taskId: string,
) => {
  const { access } = await getTaskAccess(
    prisma,
    userId,
    organizationId,
    taskId,
  );
  const task = await prisma.task.findUniqueOrThrow({
    where: { id: taskId },
    select: {
      ...taskSelect,
      parentTask: { select: { id: true, title: true, status: true } },
      subtasks: {
        where: { archivedAt: null },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
        },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      },
      project: { select: { id: true, name: true, projectKey: true } },
    },
  });
  return { ...formatTask(task), permissions: permissionsOf(access) };
};

const updateTask = async (
  userId: string,
  organizationId: string,
  taskId: string,
  payload: IUpdateTask,
) => {
  const { task, before, watchers } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task: current }) => {
      const before = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: {
          status: true,
          priority: true,
          dueDate: true,
          startDate: true,
          parentTaskId: true,
        },
      });
      const startDate =
        payload.startDate !== undefined ? payload.startDate : before.startDate;
      const dueDate =
        payload.dueDate !== undefined ? payload.dueDate : before.dueDate;
      if (startDate && dueDate && dueDate < startDate) {
        throw new ApiError(
          400,
          "INVALID_DATES",
          "dueDate must be on or after startDate",
        );
      }
      if (payload.milestoneId !== undefined) {
        await validateMilestone(
          tx,
          organizationId,
          current.projectId,
          payload.milestoneId,
        );
      }
      const parentChanged =
        payload.parentTaskId !== undefined &&
        payload.parentTaskId !== before.parentTaskId;
      if (parentChanged) {
        await validateParent(
          tx,
          organizationId,
          current.projectId,
          payload.parentTaskId,
          taskId,
        );
      }

      const data: Prisma.TaskUncheckedUpdateInput = { ...payload };
      const statusChanged =
        payload.status !== undefined && payload.status !== current.status;
      if (statusChanged || parentChanged) {
        await lockProject(tx, current.projectId);
        if (statusChanged)
          Object.assign(
            data,
            await validateStatusChange(tx, current, payload.status!),
          );
        // A task that changes column or parent goes to the end of its new column.
        data.position = await nextPosition(
          tx,
          current.projectId,
          payload.status ?? current.status,
          payload.parentTaskId !== undefined
            ? payload.parentTaskId
            : before.parentTaskId,
        );
      }
      await tx.task.update({ where: { id: taskId }, data });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: statusChanged ? "task.status_changed" : "task.updated",
        metadata: {
          projectId: current.projectId,
          changes: Object.keys(payload),
          ...(statusChanged && { from: current.status, to: payload.status }),
        },
      });
      return {
        task: await loadTask(tx, taskId),
        before,
        watchers: await watchersOf(tx, taskId),
      };
    },
  );

  emitToProject(task.projectId, "task:updated", task);
  const changes = [
    payload.status &&
      payload.status !== before.status &&
      `status ${before.status} → ${task.status}`,
    payload.priority &&
      payload.priority !== before.priority &&
      `priority ${task.priority}`,
    payload.dueDate !== undefined &&
      payload.dueDate?.getTime() !== before.dueDate?.getTime() &&
      `due date ${task.dueDate?.toISOString().slice(0, 10) ?? "removed"}`,
  ].filter(Boolean);
  if (changes.length) {
    await notifyUsers({
      organizationId,
      userIds: watchers,
      actorId: userId,
      type: "TASK_UPDATED",
      title: `Task updated: ${task.title}`,
      message: `Changed ${changes.join(", ")}`,
      entityType: "TASK",
      entityId: taskId,
    });
  }
  return task;
};

// Kanban drag and drop: move a card to an index in a (possibly different) column.
const moveTask = async (
  userId: string,
  organizationId: string,
  taskId: string,
  payload: IMoveTask,
) => {
  const { task, statusChanged, from, watchers } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task: current }) => {
      await lockProject(tx, current.projectId);
      const target = payload.status ?? current.status;
      const statusChanged = target !== current.status;
      const extra = statusChanged
        ? await validateStatusChange(tx, current, target)
        : {};

      const column = await tx.task.findMany({
        where: {
          projectId: current.projectId,
          status: target,
          parentTaskId: current.parentTaskId,
          archivedAt: null,
          id: { not: taskId },
        },
        select: { id: true, position: true },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      });
      const index = Math.min(payload.position, column.length);
      const ordered = [
        ...column.slice(0, index),
        { id: taskId, position: -1 },
        ...column.slice(index),
      ];
      // Renumber only rows whose position changes.
      for (const [position, row] of ordered.entries()) {
        if (row.id === taskId) {
          await tx.task.update({
            where: { id: taskId },
            data: { status: target, position, ...extra },
          });
        } else if (row.position !== position) {
          await tx.task.update({ where: { id: row.id }, data: { position } });
        }
      }
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: statusChanged ? "task.status_changed" : "task.moved",
        metadata: {
          projectId: current.projectId,
          from: current.status,
          to: target,
          position: index,
        },
      });
      return {
        task: await loadTask(tx, taskId),
        statusChanged,
        from: current.status,
        watchers: statusChanged ? await watchersOf(tx, taskId) : [],
      };
    },
  );

  emitToProject(task.projectId, "task:moved", {
    taskId,
    from,
    to: task.status,
    position: task.position,
    task,
  });
  if (statusChanged) {
    await notifyUsers({
      organizationId,
      userIds: watchers,
      actorId: userId,
      type: "TASK_UPDATED",
      title: `Task updated: ${task.title}`,
      message: `Status changed from ${from} to ${task.status}`,
      entityType: "TASK",
      entityId: taskId,
    });
  }
  return task;
};

// Archiving is the delete operation; managers or the task creator may do it.
const setArchived = async (
  userId: string,
  organizationId: string,
  taskId: string,
  archived: boolean,
) => {
  const task = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task: current, access }) => {
      if (!access.canManage && current.createdById !== userId) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Only the task creator or a project manager can do this",
        );
      }
      if ((current.archivedAt !== null) === archived) {
        throw new ApiError(
          409,
          archived ? "TASK_ARCHIVED" : "TASK_NOT_ARCHIVED",
          archived ? "Task is already archived" : "Task is not archived",
        );
      }
      const now = new Date();
      if (archived) {
        // Subtasks are archived with their parent.
        await tx.task.updateMany({
          where: { parentTaskId: taskId, archivedAt: null },
          data: { archivedAt: now },
        });
      } else if (current.parentTaskId) {
        const parent = await tx.task.findUnique({
          where: { id: current.parentTaskId },
          select: { archivedAt: true },
        });
        if (parent?.archivedAt) {
          throw new ApiError(
            409,
            "PARENT_ARCHIVED",
            "Restore the parent task first",
          );
        }
      }
      await tx.task.update({
        where: { id: taskId },
        data: archived
          ? { archivedAt: now }
          : {
              archivedAt: null,
              position: await nextPosition(
                tx,
                current.projectId,
                current.status,
                current.parentTaskId,
              ),
            },
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: archived ? "task.archived" : "task.restored",
        metadata: { projectId: current.projectId, title: current.title },
      });
      return loadTask(tx, taskId);
    },
    { allowArchivedTask: true },
  );
  emitToProject(
    task.projectId,
    archived ? "task:archived" : "task:restored",
    task,
  );
  return task;
};

const listSubtasks = async (
  userId: string,
  organizationId: string,
  taskId: string,
  query: IPagination,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  const where: Prisma.TaskWhereInput = {
    organizationId,
    parentTaskId: taskId,
    archivedAt: null,
  };
  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      select: taskSelect,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.task.count({ where }),
  ]);
  return {
    data: tasks.map(formatTask),
    pagination: buildPagination(query, total),
  };
};

// Tasks assigned to me across the projects I can still see in this organization.
const getMyTasks = async (
  userId: string,
  organizationId: string,
  query: IMyTasksQuery,
) => {
  const actor = await assertOrgRole(
    prisma,
    userId,
    organizationId,
    orgRoles.read,
  );
  const where: Prisma.TaskWhereInput = {
    AND: [
      { organizationId, archivedAt: null, assignees: { some: { userId } } },
      {
        project: {
          archivedAt: null,
          ...visibleProjectsWhere(userId, actor.role),
        },
      },
      query.projectId ? { projectId: query.projectId } : {},
      query.includeDone || query.status ? {} : { status: { not: "DONE" } },
      ...buildTaskWhere(userId, query),
    ],
  };
  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      select: {
        ...taskSelect,
        project: { select: { id: true, name: true, projectKey: true } },
      },
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
      ],
      ...toSkipTake(query),
    }),
    prisma.task.count({ where }),
  ]);
  return {
    data: tasks.map(formatTask),
    pagination: buildPagination(query, total),
  };
};

export const taskService = {
  createTask,
  listTasks,
  getBoard,
  getTask,
  updateTask,
  moveTask,
  archiveTask: (userId: string, organizationId: string, taskId: string) =>
    setArchived(userId, organizationId, taskId, true),
  restoreTask: (userId: string, organizationId: string, taskId: string) =>
    setArchived(userId, organizationId, taskId, false),
  listSubtasks,
  getMyTasks,
};
