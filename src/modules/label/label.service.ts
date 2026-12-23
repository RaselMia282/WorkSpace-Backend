import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { assertOrgRole, orgRoles } from "../organization/organization.access";
import { getTaskAccess, withTaskAccess } from "../task/task.access";

export const labelSelect = {
  id: true,
  organizationId: true,
  name: true,
  color: true,
  createdById: true,
  createdAt: true,
} satisfies Prisma.LabelSelect;

const labelNotFound = () =>
  new ApiError(404, "LABEL_NOT_FOUND", "Label not found");
const labelTaken = () =>
  new ApiError(
    409,
    "LABEL_EXISTS",
    "A label with this name already exists in the organization",
  );

const ensureNameFree = async (
  db: Prisma.TransactionClient | typeof prisma,
  organizationId: string,
  name: string,
  exceptId?: string,
) => {
  const clash = await db.label.findFirst({
    where: {
      organizationId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (clash) throw labelTaken();
};

const onConflict = (error: unknown): never => {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw labelTaken();
  }
  throw error;
};

const listLabels = async (
  userId: string,
  organizationId: string,
  query: { page: number; limit: number; search?: string },
) => {
  await assertOrgRole(prisma, userId, organizationId, orgRoles.read);
  const where: Prisma.LabelWhereInput = {
    organizationId,
    ...(query.search && {
      name: { contains: query.search, mode: "insensitive" },
    }),
  };
  const [labels, total] = await prisma.$transaction([
    prisma.label.findMany({
      where,
      select: { ...labelSelect, _count: { select: { tasks: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.label.count({ where }),
  ]);
  const data = labels.map(({ _count, ...label }) => ({
    ...label,
    taskCount: _count.tasks,
  }));
  return { data, pagination: buildPagination(query, total) };
};

// Any active organization member can create a reusable label.
const createLabel = async (
  userId: string,
  organizationId: string,
  // Zod validated both fields; tsconfig strict=false widens the inferred type.
  payload: { name: string; color?: string },
) => {
  await assertOrgRole(prisma, userId, organizationId, orgRoles.read);
  await ensureNameFree(prisma, organizationId, payload.name);
  return prisma.label
    .create({
      data: {
        name: payload.name,
        color: payload.color as string,
        organizationId,
        createdById: userId,
      },
      select: labelSelect,
    })
    .catch(onConflict);
};

// The creator or an organization owner/admin may change or delete a label.
const manageableLabel = async (
  userId: string,
  organizationId: string,
  labelId: string,
) => {
  const actor = await assertOrgRole(
    prisma,
    userId,
    organizationId,
    orgRoles.read,
  );
  const label = await prisma.label.findFirst({
    where: { id: labelId, organizationId },
    select: { id: true, createdById: true },
  });
  if (!label) throw labelNotFound();
  if (actor.role === "MEMBER" && label.createdById !== userId) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only the label creator or an admin can change this label",
    );
  }
  return label;
};

const updateLabel = async (
  userId: string,
  organizationId: string,
  labelId: string,
  payload: { name?: string; color?: string },
) => {
  await manageableLabel(userId, organizationId, labelId);
  if (payload.name)
    await ensureNameFree(prisma, organizationId, payload.name, labelId);
  return prisma.label
    .update({ where: { id: labelId }, data: payload, select: labelSelect })
    .catch(onConflict);
};

const deleteLabel = async (
  userId: string,
  organizationId: string,
  labelId: string,
) => {
  await manageableLabel(userId, organizationId, labelId);
  // TaskLabel rows cascade with the label.
  const removedFromTasks = await prisma.taskLabel.count({ where: { labelId } });
  await prisma.label.delete({ where: { id: labelId } });
  return { id: labelId, removedFromTasks };
};

/** Labels must belong to the task's organization. */
export const assertLabelsInOrganization = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  labelIds: string[],
) => {
  const unique = [...new Set(labelIds)];
  if (!unique.length) return unique;
  const found = await tx.label.findMany({
    where: { organizationId, id: { in: unique } },
    select: { id: true },
  });
  if (found.length !== unique.length) {
    throw new ApiError(
      400,
      "INVALID_LABEL",
      "One or more labels do not exist in this organization",
    );
  }
  return unique;
};

const taskLabels = (
  db: Prisma.TransactionClient | typeof prisma,
  taskId: string,
) =>
  db.taskLabel
    .findMany({
      where: { taskId },
      select: { label: { select: { id: true, name: true, color: true } } },
      orderBy: { label: { name: "asc" } },
    })
    .then((rows) => rows.map(({ label }) => label));

const listTaskLabels = async (
  userId: string,
  organizationId: string,
  taskId: string,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  return taskLabels(prisma, taskId);
};

const attachLabels = async (
  userId: string,
  organizationId: string,
  taskId: string,
  labelIds: string[],
) => {
  const { labels, projectId } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task }) => {
      const valid = await assertLabelsInOrganization(
        tx,
        organizationId,
        labelIds,
      );
      const { count } = await tx.taskLabel.createMany({
        data: valid.map((labelId) => ({ organizationId, taskId, labelId })),
        skipDuplicates: true,
      });
      if (count) {
        await recordActivity(tx, {
          organizationId,
          actorId: userId,
          entityType: "TASK",
          entityId: taskId,
          action: "task.labels_added",
          metadata: { projectId: task.projectId, labelIds: valid },
        });
      }
      return {
        labels: await taskLabels(tx, taskId),
        projectId: task.projectId,
      };
    },
  );
  emitToProject(projectId, "task:labels", { taskId, labels });
  return labels;
};

const detachLabel = async (
  userId: string,
  organizationId: string,
  taskId: string,
  labelId: string,
) => {
  const { labels, projectId } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "contribute",
    async (tx, { task }) => {
      const { count } = await tx.taskLabel.deleteMany({
        where: { taskId, labelId, organizationId },
      });
      if (!count)
        throw new ApiError(
          404,
          "TASK_LABEL_NOT_FOUND",
          "Label is not attached to this task",
        );
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: "task.label_removed",
        metadata: { projectId: task.projectId, labelId },
      });
      return {
        labels: await taskLabels(tx, taskId),
        projectId: task.projectId,
      };
    },
  );
  emitToProject(projectId, "task:labels", { taskId, labels });
  return labels;
};

export const labelService = {
  listLabels,
  createLabel,
  updateLabel,
  deleteLabel,
  listTaskLabels,
  attachLabels,
  detachLabel,
};
