import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { getProjectAccess, withProjectAccess } from "../project/project.access";
import type {
  ICreateMilestone,
  IMilestoneList,
  IUpdateMilestone,
} from "./milestone.interface";

const milestoneSelect = {
  id: true,
  organizationId: true,
  projectId: true,
  name: true,
  description: true,
  status: true,
  dueDate: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.MilestoneSelect;

const milestoneNotFound = () =>
  new ApiError(404, "MILESTONE_NOT_FOUND", "Milestone not found");

// Progress counts the milestone's active tasks and how many are DONE.
const withProgress = async <T extends { id: string }>(milestones: T[]) => {
  if (!milestones.length) return [];
  const groups = await prisma.task.groupBy({
    by: ["milestoneId", "status"],
    where: {
      milestoneId: { in: milestones.map((m) => m.id) },
      archivedAt: null,
    },
    _count: { _all: true },
  });
  return milestones.map((milestone) => {
    const own = groups.filter((group) => group.milestoneId === milestone.id);
    const totalTasks = own.reduce((sum, group) => sum + group._count._all, 0);
    const doneTasks = own
      .filter((group) => group.status === "DONE")
      .reduce((sum, group) => sum + group._count._all, 0);
    return {
      ...milestone,
      progress: {
        totalTasks,
        doneTasks,
        percent: totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0,
      },
    };
  });
};

const listMilestones = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: IMilestoneList,
) => {
  await getProjectAccess(prisma, userId, organizationId, projectId);
  const where: Prisma.MilestoneWhereInput = {
    organizationId,
    projectId,
    status: query.status,
  };
  const [milestones, total] = await prisma.$transaction([
    prisma.milestone.findMany({
      where,
      select: milestoneSelect,
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
      ],
      ...toSkipTake(query),
    }),
    prisma.milestone.count({ where }),
  ]);
  return {
    data: await withProgress(milestones),
    pagination: buildPagination(query, total),
  };
};

const getMilestone = async (
  userId: string,
  organizationId: string,
  projectId: string,
  milestoneId: string,
) => {
  await getProjectAccess(prisma, userId, organizationId, projectId);
  const milestone = await prisma.milestone.findFirst({
    where: { id: milestoneId, organizationId, projectId },
    select: milestoneSelect,
  });
  if (!milestone) throw milestoneNotFound();
  const [withStats] = await withProgress([milestone]);
  return withStats;
};

const createMilestone = (
  userId: string,
  organizationId: string,
  projectId: string,
  payload: ICreateMilestone,
) =>
  withProjectAccess(userId, organizationId, projectId, "manage", async (tx) => {
    const milestone = await tx.milestone.create({
      data: { ...payload, organizationId, projectId, createdById: userId },
      select: milestoneSelect,
    });
    await recordActivity(tx, {
      organizationId,
      actorId: userId,
      entityType: "MILESTONE",
      entityId: milestone.id,
      action: "milestone.created",
      metadata: { projectId, name: milestone.name },
    });
    return milestone;
  });

const updateMilestone = (
  userId: string,
  organizationId: string,
  projectId: string,
  milestoneId: string,
  payload: IUpdateMilestone,
) =>
  withProjectAccess(userId, organizationId, projectId, "manage", async (tx) => {
    const existing = await tx.milestone.findFirst({
      where: { id: milestoneId, organizationId, projectId },
      select: { status: true },
    });
    if (!existing) throw milestoneNotFound();
    const milestone = await tx.milestone.update({
      where: { id: milestoneId },
      data: payload,
      select: milestoneSelect,
    });
    await recordActivity(tx, {
      organizationId,
      actorId: userId,
      entityType: "MILESTONE",
      entityId: milestoneId,
      action:
        payload.status && payload.status !== existing.status
          ? "milestone.status_changed"
          : "milestone.updated",
      metadata: {
        projectId,
        changes: Object.keys(payload),
        from: existing.status,
        to: milestone.status,
      },
    });
    return milestone;
  });

const deleteMilestone = (
  userId: string,
  organizationId: string,
  projectId: string,
  milestoneId: string,
) =>
  withProjectAccess(userId, organizationId, projectId, "manage", async (tx) => {
    const milestone = await tx.milestone.findFirst({
      where: { id: milestoneId, organizationId, projectId },
      select: { id: true, name: true },
    });
    if (!milestone) throw milestoneNotFound();
    // Tasks stay in the project; they only lose the milestone link.
    const { count: detachedTasks } = await tx.task.updateMany({
      where: { organizationId, milestoneId },
      data: { milestoneId: null },
    });
    await tx.milestone.delete({ where: { id: milestoneId } });
    await recordActivity(tx, {
      organizationId,
      actorId: userId,
      entityType: "MILESTONE",
      entityId: milestoneId,
      action: "milestone.deleted",
      metadata: { projectId, name: milestone.name, detachedTasks },
    });
    return { id: milestoneId, detachedTasks };
  });

export const milestoneService = {
  listMilestones,
  getMilestone,
  createMilestone,
  updateMilestone,
  deleteMilestone,
};
