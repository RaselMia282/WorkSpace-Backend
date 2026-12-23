import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import {
  buildPagination,
  type IPagination,
  toSkipTake,
} from "../../utils/pagination";
import {
  listActivity,
  recordActivity,
} from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import {
  orgRoles,
  withOrganizationAccess,
} from "../organization/organization.access";
import { assertOrgRole } from "../organization/organization.access";
import {
  getProjectAccess,
  permissionsOf,
  visibleProjectsWhere,
  withProjectAccess,
} from "./project.access";
import type {
  ICreateProject,
  IProjectList,
  IUpdateProject,
} from "./project.interface";

export const projectSelect = {
  id: true,
  organizationId: true,
  workspaceId: true,
  name: true,
  projectKey: true,
  description: true,
  status: true,
  visibility: true,
  startDate: true,
  dueDate: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
  workspace: { select: { id: true, name: true, slug: true } },
  createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
  _count: {
    select: {
      members: true,
      milestones: true,
      tasks: { where: { archivedAt: null } },
    },
  },
} satisfies Prisma.ProjectSelect;

const keyTaken = () =>
  new ApiError(
    409,
    "PROJECT_KEY_TAKEN",
    "Project key is already used in this organization",
  );

// "Mobile Banking App" -> "MBA"; single words use their first letters.
const keyFromName = (name: string) => {
  const words = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let key =
    words.length > 1
      ? words.map((word) => word[0]).join("")
      : (words[0] ?? "").slice(0, 4);
  key = key
    .toUpperCase()
    .replace(/^[^A-Z]+/, "")
    .slice(0, 6);
  return key.length >= 2 ? key : `PRJ${key}`.slice(0, 6);
};

const uniqueProjectKey = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  base: string,
) => {
  const taken = new Set(
    (
      await tx.project.findMany({
        where: { organizationId, projectKey: { startsWith: base } },
        select: { projectKey: true },
      })
    ).map(({ projectKey }) => projectKey),
  );
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base.slice(0, 10 - String(suffix).length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw keyTaken();
};

const handleKeyConflict = (error: unknown): never => {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw keyTaken();
  }
  throw error;
};

const createProject = (
  userId: string,
  organizationId: string,
  workspaceId: string,
  payload: ICreateProject,
) =>
  withOrganizationAccess(
    userId,
    organizationId,
    orgRoles.update,
    async (tx) => {
      const workspace = await tx.workspace.findFirst({
        where: { id: workspaceId, organizationId, archivedAt: null },
        select: { id: true },
      });
      if (!workspace) {
        throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found");
      }

      let projectKey = payload.projectKey;
      if (projectKey) {
        const exists = await tx.project.findUnique({
          where: { organizationId_projectKey: { organizationId, projectKey } },
          select: { id: true },
        });
        if (exists) throw keyTaken();
      } else {
        projectKey = await uniqueProjectKey(
          tx,
          organizationId,
          keyFromName(payload.name),
        );
      }

      const project = await tx.project.create({
        data: {
          organizationId,
          workspaceId,
          name: payload.name,
          projectKey,
          description: payload.description,
          status: payload.status,
          visibility: payload.visibility,
          startDate: payload.startDate,
          dueDate: payload.dueDate,
          createdById: userId,
          // The creator manages the project.
          members: {
            create: { userId, role: "MANAGER", addedById: userId },
          },
        },
        select: projectSelect,
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "PROJECT",
        entityId: project.id,
        action: "project.created",
        metadata: { projectId: project.id, name: project.name, projectKey },
      });
      return project;
    },
  ).catch(handleKeyConflict);

const listProjects = async (
  userId: string,
  organizationId: string,
  query: IProjectList,
) => {
  const actor = await assertOrgRole(
    prisma,
    userId,
    organizationId,
    orgRoles.read,
  );
  const where: Prisma.ProjectWhereInput = {
    AND: [
      { organizationId },
      visibleProjectsWhere(userId, actor.role),
      query.mine ? { members: { some: { userId } } } : {},
      query.includeArchived ? {} : { archivedAt: null },
      query.workspaceId ? { workspaceId: query.workspaceId } : {},
      query.status ? { status: query.status } : {},
      query.visibility ? { visibility: query.visibility } : {},
      query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { projectKey: { contains: query.search, mode: "insensitive" } },
              { description: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };
  const [projects, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      select: {
        ...projectSelect,
        members: { where: { userId }, select: { role: true } },
      },
      orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.project.count({ where }),
  ]);
  const data = projects.map(({ members, ...project }) => ({
    ...project,
    myRole: members[0]?.role ?? null,
  }));
  return { data, pagination: buildPagination(query, total) };
};

const getProject = async (
  userId: string,
  organizationId: string,
  projectId: string,
) => {
  const access = await getProjectAccess(
    prisma,
    userId,
    organizationId,
    projectId,
  );
  const [project, taskStatusGroups] = await prisma.$transaction([
    prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: projectSelect,
    }),
    prisma.task.groupBy({
      by: ["status"],
      where: { projectId, organizationId, archivedAt: null },
      orderBy: { status: "asc" },
      _count: { _all: true },
    }),
  ]);
  const taskCounts = Object.fromEntries(
    taskStatusGroups.map((group) => [
      group.status,
      (group._count as { _all: number })._all,
    ]),
  );
  return { ...project, taskCounts, permissions: permissionsOf(access) };
};

const updateProject = async (
  userId: string,
  organizationId: string,
  projectId: string,
  payload: IUpdateProject,
) => {
  const { project, before, memberIds } = await withProjectAccess(
    userId,
    organizationId,
    projectId,
    "manage",
    async (tx) => {
      const before = await tx.project.findUniqueOrThrow({
        where: { id: projectId },
        select: {
          name: true,
          status: true,
          dueDate: true,
          startDate: true,
          projectKey: true,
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
      if (payload.projectKey && payload.projectKey !== before.projectKey) {
        const exists = await tx.project.findUnique({
          where: {
            organizationId_projectKey: {
              organizationId,
              projectKey: payload.projectKey,
            },
          },
          select: { id: true },
        });
        if (exists) throw keyTaken();
      }
      const project = await tx.project.update({
        where: { id: projectId, organizationId },
        data: payload,
        select: projectSelect,
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "project.updated",
        metadata: { projectId, changes: Object.keys(payload) },
      });
      const members = await tx.projectMember.findMany({
        where: { projectId },
        select: { userId: true },
      });
      return {
        project,
        before,
        memberIds: members.map((member) => member.userId),
      };
    },
  ).catch(handleKeyConflict);

  // Status and deadline changes matter to the whole team.
  const statusChanged = payload.status && payload.status !== before.status;
  const dueChanged =
    payload.dueDate !== undefined &&
    payload.dueDate?.getTime() !== before.dueDate?.getTime();
  if (statusChanged || dueChanged) {
    await notifyUsers({
      organizationId,
      userIds: memberIds,
      actorId: userId,
      type: "PROJECT_UPDATED",
      title: `Project ${project.name} updated`,
      message: statusChanged
        ? `Status changed from ${before.status} to ${project.status}`
        : `Due date changed to ${project.dueDate?.toISOString().slice(0, 10) ?? "none"}`,
      entityType: "PROJECT",
      entityId: projectId,
    });
  }
  return project;
};

const setArchived = (
  userId: string,
  organizationId: string,
  projectId: string,
  archived: boolean,
) =>
  withProjectAccess(
    userId,
    organizationId,
    projectId,
    "manage",
    async (tx, access) => {
      if (access.isArchived === archived) {
        throw new ApiError(
          409,
          archived ? "PROJECT_ARCHIVED" : "PROJECT_NOT_ARCHIVED",
          archived ? "Project is already archived" : "Project is not archived",
        );
      }
      const project = await tx.project.update({
        where: { id: projectId, organizationId },
        data: { archivedAt: archived ? new Date() : null },
        select: projectSelect,
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "PROJECT",
        entityId: projectId,
        action: archived ? "project.archived" : "project.restored",
        metadata: { projectId },
      });
      return project;
    },
    { allowArchived: true },
  );

const getProjectActivity = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: IPagination,
) => {
  await getProjectAccess(prisma, userId, organizationId, projectId);
  return listActivity(
    {
      organizationId,
      OR: [
        { entityType: "PROJECT", entityId: projectId },
        { metadata: { path: ["projectId"], equals: projectId } },
      ],
    },
    query,
  );
};

export const projectService = {
  createProject,
  listProjects,
  getProject,
  updateProject,
  archiveProject: (userId: string, organizationId: string, projectId: string) =>
    setArchived(userId, organizationId, projectId, true),
  restoreProject: (userId: string, organizationId: string, projectId: string) =>
    setArchived(userId, organizationId, projectId, false),
  getProjectActivity,
};
