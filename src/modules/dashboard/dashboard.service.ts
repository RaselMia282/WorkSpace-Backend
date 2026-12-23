import { Prisma } from "../../generated/prisma/client";
import type {
  OrganizationRole,
  TaskPriority,
  TaskStatus,
} from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  buildPagination,
  type IPagination,
  toSkipTake,
} from "../../utils/pagination";
import { activitySelect } from "../activityLog/activityLog.service";
import { assertOrgRole, orgRoles } from "../organization/organization.access";
import {
  getProjectAccess,
  visibleProjectsWhere,
} from "../project/project.access";
import { TASK_STATUSES } from "../task/task.constants";

const DAY = 24 * 60 * 60 * 1000;
const PRIORITIES: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

const startOfDay = (date: Date) =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
const dayKey = (date: Date) => date.toISOString().slice(0, 10);

const countBy = <K extends string>(
  keys: K[],
  groups: { key: K; count: number }[],
) =>
  Object.fromEntries(
    keys.map((key) => [key, groups.find((g) => g.key === key)?.count ?? 0]),
  ) as Record<K, number>;

const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0;

// Bucket timestamps into consecutive days (UTC) ending today.
const dailySeries = (dates: Date[], days: number, now: Date) => {
  const start = startOfDay(new Date(now.getTime() - (days - 1) * DAY));
  const counts = new Map<string, number>();
  for (const date of dates)
    counts.set(dayKey(date), (counts.get(dayKey(date)) ?? 0) + 1);
  return Array.from({ length: days }, (_, index) => {
    const date = dayKey(new Date(start.getTime() + index * DAY));
    return { date, count: counts.get(date) ?? 0 };
  });
};

const visibleProjectIds = async (
  userId: string,
  organizationId: string,
  role: OrganizationRole,
  workspaceId?: string,
) =>
  (
    await prisma.project.findMany({
      where: {
        organizationId,
        archivedAt: null,
        workspaceId,
        ...visibleProjectsWhere(userId, role),
      },
      select: { id: true },
    })
  ).map(({ id }) => id);

// Organization dashboard for the signed-in user, limited to projects they can see.
const getDashboard = async (
  userId: string,
  organizationId: string,
  query: { workspaceId?: string; trendDays: number },
) => {
  const actor = await assertOrgRole(
    prisma,
    userId,
    organizationId,
    orgRoles.read,
  );
  const projectIds = await visibleProjectIds(
    userId,
    organizationId,
    actor.role,
    query.workspaceId,
  );
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * DAY);
  const trendStart = startOfDay(
    new Date(now.getTime() - (query.trendDays - 1) * DAY),
  );
  const taskScope: Prisma.TaskWhereInput = {
    organizationId,
    projectId: { in: projectIds },
    archivedAt: null,
  };
  const mine: Prisma.TaskWhereInput = {
    ...taskScope,
    assignees: { some: { userId } },
  };

  const [
    organization,
    workspaces,
    members,
    projectStatus,
    taskStatus,
    taskPriority,
    overdue,
    myOpen,
    myOverdue,
    myDueThisWeek,
    myDoneThisWeek,
    upcoming,
    completed,
    created,
    recentActivity,
  ] = await prisma.$transaction([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { id: true, name: true, slug: true, logoUrl: true },
    }),
    prisma.workspace.count({ where: { organizationId, archivedAt: null } }),
    prisma.organizationMember.count({
      where: { organizationId, status: "ACTIVE" },
    }),
    prisma.project.groupBy({
      by: ["status"],
      where: { id: { in: projectIds } },
      orderBy: { status: "asc" },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["status"],
      where: taskScope,
      orderBy: { status: "asc" },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["priority"],
      where: taskScope,
      orderBy: { priority: "asc" },
      _count: { _all: true },
    }),
    prisma.task.count({
      where: { ...taskScope, status: { not: "DONE" }, dueDate: { lt: now } },
    }),
    prisma.task.count({ where: { ...mine, status: { not: "DONE" } } }),
    prisma.task.count({
      where: { ...mine, status: { not: "DONE" }, dueDate: { lt: now } },
    }),
    prisma.task.count({
      where: {
        ...mine,
        status: { not: "DONE" },
        dueDate: { gte: now, lte: weekAhead },
      },
    }),
    prisma.task.count({
      where: {
        ...mine,
        status: "DONE",
        completedAt: { gte: new Date(now.getTime() - 7 * DAY) },
      },
    }),
    prisma.task.findMany({
      where: {
        ...mine,
        status: { not: "DONE" },
        dueDate: { gte: now, lte: weekAhead },
      },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        project: { select: { id: true, name: true, projectKey: true } },
      },
      orderBy: { dueDate: "asc" },
      take: 10,
    }),
    prisma.task.findMany({
      where: { ...taskScope, completedAt: { gte: trendStart } },
      select: { completedAt: true },
    }),
    prisma.task.findMany({
      where: { ...taskScope, createdAt: { gte: trendStart } },
      select: { createdAt: true },
    }),
    prisma.activityLog.findMany({
      where:
        actor.role === "MEMBER"
          ? {
              organizationId,
              OR: [
                { entityType: "PROJECT", entityId: { in: projectIds } },
                ...projectIds.map((projectId) => ({
                  metadata: { path: ["projectId"], equals: projectId },
                })),
              ],
            }
          : { organizationId },
      select: activitySelect,
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  const tasksByStatus = countBy(
    TASK_STATUSES,
    taskStatus.map((g) => ({
      key: g.status,
      count: (g._count as { _all: number })._all,
    })),
  );
  const totalTasks = Object.values(tasksByStatus).reduce(
    (sum, value) => sum + value,
    0,
  );
  return {
    organization: { ...organization, myRole: actor.role },
    totals: {
      workspaces,
      members,
      projects: projectIds.length,
      tasks: totalTasks,
      overdueTasks: overdue,
      completionRate: percent(tasksByStatus.DONE, totalTasks),
    },
    projectsByStatus: countBy(
      ["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"],
      projectStatus.map((g) => ({
        key: g.status,
        count: (g._count as { _all: number })._all,
      })),
    ),
    tasksByStatus,
    tasksByPriority: countBy(
      PRIORITIES,
      taskPriority.map((g) => ({
        key: g.priority,
        count: (g._count as { _all: number })._all,
      })),
    ),
    myTasks: {
      open: myOpen,
      overdue: myOverdue,
      dueThisWeek: myDueThisWeek,
      completedThisWeek: myDoneThisWeek,
    },
    upcomingDeadlines: upcoming,
    trend: {
      days: query.trendDays,
      created: dailySeries(
        created.map((t) => t.createdAt),
        query.trendDays,
        now,
      ),
      completed: dailySeries(
        completed.map((t) => t.completedAt!),
        query.trendDays,
        now,
      ),
    },
    recentActivity,
  };
};

// Project analytics and report (PRD Phase 5).
const getProjectAnalytics = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: { weeks: number },
) => {
  const access = await getProjectAccess(
    prisma,
    userId,
    organizationId,
    projectId,
  );
  const now = new Date();
  const since = startOfDay(new Date(now.getTime() - query.weeks * 7 * DAY));
  const scope: Prisma.TaskWhereInput = {
    organizationId,
    projectId,
    archivedAt: null,
  };

  const [
    project,
    byStatus,
    byPriority,
    overdue,
    unassigned,
    assignments,
    milestones,
    recent,
  ] = await prisma.$transaction([
    prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        projectKey: true,
        status: true,
        startDate: true,
        dueDate: true,
        archivedAt: true,
      },
    }),
    prisma.task.groupBy({
      by: ["status"],
      where: scope,
      orderBy: { status: "asc" },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["priority"],
      where: scope,
      orderBy: { priority: "asc" },
      _count: { _all: true },
    }),
    prisma.task.count({
      where: { ...scope, status: { not: "DONE" }, dueDate: { lt: now } },
    }),
    prisma.task.count({
      where: { ...scope, status: { not: "DONE" }, assignees: { none: {} } },
    }),
    prisma.taskAssignee.findMany({
      where: { organizationId, task: scope },
      select: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
        task: { select: { status: true, dueDate: true } },
      },
    }),
    prisma.milestone.findMany({
      where: { organizationId, projectId },
      select: {
        id: true,
        name: true,
        status: true,
        dueDate: true,
        tasks: { where: { archivedAt: null }, select: { status: true } },
      },
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
      ],
    }),
    prisma.task.findMany({
      where: {
        ...scope,
        OR: [{ createdAt: { gte: since } }, { completedAt: { gte: since } }],
      },
      select: { createdAt: true, completedAt: true },
    }),
  ]);

  const tasksByStatus = countBy(
    TASK_STATUSES,
    byStatus.map((g) => ({
      key: g.status,
      count: (g._count as { _all: number })._all,
    })),
  );
  const total = Object.values(tasksByStatus).reduce(
    (sum, value) => sum + value,
    0,
  );

  const workload = new Map<
    string,
    {
      user: (typeof assignments)[number]["user"];
      open: number;
      done: number;
      overdue: number;
    }
  >();
  for (const { user, task } of assignments) {
    const row = workload.get(user.id) ?? { user, open: 0, done: 0, overdue: 0 };
    if (task.status === "DONE") row.done++;
    else {
      row.open++;
      if (task.dueDate && task.dueDate < now) row.overdue++;
    }
    workload.set(user.id, row);
  }

  const weekly = Array.from({ length: query.weeks }, (_, index) => {
    const start = new Date(since.getTime() + index * 7 * DAY);
    const end = new Date(start.getTime() + 7 * DAY);
    const inWeek = (date: Date | null) => !!date && date >= start && date < end;
    return {
      weekStart: dayKey(start),
      created: recent.filter((t) => inWeek(t.createdAt)).length,
      completed: recent.filter((t) => inWeek(t.completedAt)).length,
    };
  });

  return {
    project,
    permissions: {
      canManage: access.canManage,
      canContribute: access.canContribute,
    },
    summary: {
      totalTasks: total,
      doneTasks: tasksByStatus.DONE,
      openTasks: total - tasksByStatus.DONE,
      overdueTasks: overdue,
      unassignedOpenTasks: unassigned,
      completionRate: percent(tasksByStatus.DONE, total),
      daysUntilDue: project.dueDate
        ? Math.ceil((project.dueDate.getTime() - now.getTime()) / DAY)
        : null,
    },
    tasksByStatus,
    tasksByPriority: countBy(
      PRIORITIES,
      byPriority.map((g) => ({
        key: g.priority,
        count: (g._count as { _all: number })._all,
      })),
    ),
    workload: [...workload.values()].sort((a, b) => b.open - a.open),
    milestones: milestones.map(({ tasks, ...milestone }) => {
      const done = tasks.filter((t) => t.status === "DONE").length;
      return {
        ...milestone,
        totalTasks: tasks.length,
        doneTasks: done,
        percent: percent(done, tasks.length),
      };
    }),
    weekly,
  };
};

// One row per visible project with progress figures.
const getProjectReport = async (
  userId: string,
  organizationId: string,
  query: IPagination & {
    workspaceId?: string;
    status?: Prisma.ProjectWhereInput["status"];
  },
) => {
  const actor = await assertOrgRole(
    prisma,
    userId,
    organizationId,
    orgRoles.read,
  );
  const where: Prisma.ProjectWhereInput = {
    organizationId,
    archivedAt: null,
    workspaceId: query.workspaceId,
    status: query.status,
    ...visibleProjectsWhere(userId, actor.role),
  };
  const [projects, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      select: {
        id: true,
        name: true,
        projectKey: true,
        status: true,
        visibility: true,
        dueDate: true,
        workspace: { select: { id: true, name: true } },
        _count: { select: { members: true } },
      },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.project.count({ where }),
  ]);
  const ids = projects.map((p) => p.id);
  const now = new Date();
  const [statusGroups, overdueGroups] = await prisma.$transaction([
    prisma.task.groupBy({
      by: ["projectId", "status"],
      where: { projectId: { in: ids }, archivedAt: null },
      orderBy: { projectId: "asc" },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["projectId"],
      where: {
        projectId: { in: ids },
        archivedAt: null,
        status: { not: "DONE" },
        dueDate: { lt: now },
      },
      orderBy: { projectId: "asc" },
      _count: { _all: true },
    }),
  ]);
  const data = projects.map(({ _count, ...project }) => {
    const groups = statusGroups.filter((g) => g.projectId === project.id);
    const count = (status?: TaskStatus) =>
      groups
        .filter((g) => !status || g.status === status)
        .reduce((sum, g) => sum + (g._count as { _all: number })._all, 0);
    const totalTasks = count();
    const doneTasks = count("DONE");
    return {
      ...project,
      members: _count.members,
      totalTasks,
      doneTasks,
      overdueTasks:
        (
          overdueGroups.find((g) => g.projectId === project.id)?._count as
            { _all: number } | undefined
        )?._all ?? 0,
      completionRate: percent(doneTasks, totalTasks),
      isOverdue:
        !!project.dueDate &&
        project.dueDate < now &&
        project.status !== "COMPLETED",
    };
  });
  return { data, pagination: buildPagination(query, total) };
};

export const dashboardService = {
  getDashboard,
  getProjectAnalytics,
  getProjectReport,
};
