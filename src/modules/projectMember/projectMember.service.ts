import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { notifyUsers } from "../notification/notification.service";
import { getProjectAccess, withProjectAccess } from "../project/project.access";
import type {
  IAddProjectMember,
  IProjectMemberList,
  IUpdateProjectMember,
} from "./projectMember.interface";

const projectMemberSelect = {
  id: true,
  organizationId: true,
  projectId: true,
  userId: true,
  role: true,
  addedById: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true, avatarUrl: true } },
} satisfies Prisma.ProjectMemberSelect;

const memberNotFound = () =>
  new ApiError(404, "PROJECT_MEMBER_NOT_FOUND", "Project member not found");

const lastManager = () =>
  new ApiError(409, "LAST_MANAGER", "A project must keep at least one manager");

const ensureAnotherManager = async (
  tx: Prisma.TransactionClient,
  projectId: string,
  memberId: string,
) => {
  const others = await tx.projectMember.count({
    where: { projectId, role: "MANAGER", id: { not: memberId } },
  });
  if (!others) throw lastManager();
};

const listMembers = async (
  userId: string,
  organizationId: string,
  projectId: string,
  query: IProjectMemberList,
) => {
  await getProjectAccess(prisma, userId, organizationId, projectId);
  const where: Prisma.ProjectMemberWhereInput = {
    projectId,
    organizationId,
    role: query.role,
  };
  const [data, total] = await prisma.$transaction([
    prisma.projectMember.findMany({
      where,
      select: projectMemberSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.projectMember.count({ where }),
  ]);
  return { data, pagination: buildPagination(query, total) };
};

const addMember = async (
  userId: string,
  organizationId: string,
  projectId: string,
  payload: IAddProjectMember,
) => {
  const { member, projectName } = await withProjectAccess(
    userId,
    organizationId,
    projectId,
    "manage",
    async (tx, access) => {
      // PRD 4.7: only active members of the same organization can join a project.
      const orgMember = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId, userId: payload.userId },
          status: "ACTIVE",
          user: { status: "ACTIVE", deletedAt: null },
        },
        select: { id: true },
      });
      if (!orgMember) {
        throw new ApiError(
          400,
          "NOT_ORGANIZATION_MEMBER",
          "User must be an active member of this organization",
        );
      }
      const existing = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId: payload.userId } },
        select: { id: true },
      });
      if (existing) {
        throw new ApiError(
          409,
          "ALREADY_PROJECT_MEMBER",
          "User is already a project member",
        );
      }
      const member = await tx.projectMember.create({
        data: {
          organizationId,
          projectId,
          userId: payload.userId,
          role: payload.role,
          addedById: userId,
        },
        select: projectMemberSelect,
      });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "project.member_added",
        metadata: { projectId, userId: payload.userId, role: payload.role },
      });
      return { member, projectName: access.projectName };
    },
  );
  await notifyUsers({
    organizationId,
    userIds: [member.userId],
    actorId: userId,
    type: "PROJECT_UPDATED",
    title: "Added to project",
    message: `You were added to ${projectName} as ${member.role}`,
    entityType: "PROJECT",
    entityId: projectId,
  });
  return member;
};

const updateMember = (
  userId: string,
  organizationId: string,
  projectId: string,
  memberId: string,
  payload: IUpdateProjectMember,
) =>
  withProjectAccess(userId, organizationId, projectId, "manage", async (tx) => {
    const target = await tx.projectMember.findFirst({
      where: { id: memberId, projectId, organizationId },
      select: { role: true, userId: true },
    });
    if (!target) throw memberNotFound();
    if (target.role === "MANAGER" && payload.role !== "MANAGER") {
      await ensureAnotherManager(tx, projectId, memberId);
    }
    const member = await tx.projectMember.update({
      where: { id: memberId },
      data: { role: payload.role },
      select: projectMemberSelect,
    });
    // Viewers cannot work on tasks, so they lose their assignments.
    if (payload.role === "VIEWER") {
      await tx.taskAssignee.deleteMany({
        where: { organizationId, userId: target.userId, task: { projectId } },
      });
    }
    await recordActivity(tx, {
      organizationId,
      actorId: userId,
      entityType: "PROJECT",
      entityId: projectId,
      action: "project.member_role_changed",
      metadata: {
        projectId,
        userId: target.userId,
        from: target.role,
        to: payload.role,
      },
    });
    return member;
  });

// Managers remove anyone; every member may remove themselves (leave the project).
const removeMember = (
  userId: string,
  organizationId: string,
  projectId: string,
  memberId: string,
) =>
  prisma.$transaction(async (tx) => {
    const access = await getProjectAccess(
      tx,
      userId,
      organizationId,
      projectId,
    );
    const target = await tx.projectMember.findFirst({
      where: { id: memberId, projectId, organizationId },
      select: { id: true, role: true, userId: true },
    });
    if (!target) throw memberNotFound();
    if (!access.canManage && target.userId !== userId) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Only project managers can remove other members",
      );
    }
    if (target.role === "MANAGER")
      await ensureAnotherManager(tx, projectId, memberId);

    const { count: unassigned } = await tx.taskAssignee.deleteMany({
      where: { organizationId, userId: target.userId, task: { projectId } },
    });
    await tx.projectMember.delete({ where: { id: target.id } });
    await recordActivity(tx, {
      organizationId,
      actorId: userId,
      entityType: "PROJECT",
      entityId: projectId,
      action:
        target.userId === userId
          ? "project.member_left"
          : "project.member_removed",
      metadata: {
        projectId,
        userId: target.userId,
        unassignedTasks: unassigned,
      },
    });
    return {
      id: target.id,
      userId: target.userId,
      unassignedTasks: unassigned,
    };
  });

export const projectMemberService = {
  listMembers,
  addMember,
  updateMember,
  removeMember,
};
