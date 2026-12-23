import { Prisma } from "../../generated/prisma/client";
import type {
  OrganizationRole,
  ProjectMemberRole,
} from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";

export type ProjectPermission = "view" | "contribute" | "manage";

export interface IProjectAccess {
  userId: string;
  organizationId: string;
  projectId: string;
  workspaceId: string;
  projectName: string;
  projectKey: string;
  orgRole: OrganizationRole;
  projectRole: ProjectMemberRole | null;
  isArchived: boolean;
  canView: boolean;
  canContribute: boolean;
  canManage: boolean;
}

type Db = Pick<Prisma.TransactionClient, "organizationMember" | "project">;

const projectNotFound = () =>
  new ApiError(404, "PROJECT_NOT_FOUND", "Project not found");

/**
 * Project access policy (PRD 2 and 7.3):
 * - organization OWNER/ADMIN manage every project of the organization;
 * - project MANAGER manages, MEMBER contributes, VIEWER reads;
 * - other active organization members may read ORGANIZATION projects only;
 * - PRIVATE projects are invisible (404) to everybody else.
 */
export const getProjectAccess = async (
  db: Db,
  userId: string,
  organizationId: string,
  projectId: string,
): Promise<IProjectAccess> => {
  const membership = await db.organizationMember.findUnique({
    where: {
      organizationId_userId: { organizationId, userId },
      status: "ACTIVE",
      organization: { deletedAt: null },
    },
    select: { role: true },
  });
  if (!membership) {
    throw new ApiError(404, "NOT_FOUND", "Organization not found");
  }

  const project = await db.project.findFirst({
    where: { id: projectId, organizationId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      projectKey: true,
      visibility: true,
      archivedAt: true,
      members: { where: { userId }, select: { role: true } },
    },
  });
  if (!project) throw projectNotFound();

  const isOrgAdmin = membership.role === "OWNER" || membership.role === "ADMIN";
  const projectRole = project.members[0]?.role ?? null;
  const canView =
    isOrgAdmin || projectRole !== null || project.visibility === "ORGANIZATION";
  if (!canView) throw projectNotFound();

  const canManage = isOrgAdmin || projectRole === "MANAGER";
  return {
    userId,
    organizationId,
    projectId: project.id,
    workspaceId: project.workspaceId,
    projectName: project.name,
    projectKey: project.projectKey,
    orgRole: membership.role,
    projectRole,
    isArchived: project.archivedAt !== null,
    canView,
    canManage,
    canContribute: canManage || projectRole === "MEMBER",
  };
};

export const assertProjectPermission = (
  access: IProjectAccess,
  permission: ProjectPermission,
  { allowArchived = false } = {},
) => {
  if (permission === "view") return;
  const allowed =
    permission === "manage" ? access.canManage : access.canContribute;
  if (!allowed) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      permission === "manage"
        ? "Only project managers and organization admins can do this"
        : "You need contributor access to this project",
    );
  }
  if (access.isArchived && !allowArchived) {
    throw new ApiError(
      409,
      "PROJECT_ARCHIVED",
      "Project is archived. Restore it before making changes",
    );
  }
};

export const permissionsOf = (access: IProjectAccess) => ({
  role: access.projectRole,
  canView: access.canView,
  canContribute: access.canContribute,
  canManage: access.canManage,
});

// Re-check access in the same transaction as the protected change.
export const withProjectAccess = <T>(
  userId: string,
  organizationId: string,
  projectId: string,
  permission: ProjectPermission,
  operation: (
    tx: Prisma.TransactionClient,
    access: IProjectAccess,
  ) => Promise<T>,
  options: { allowArchived?: boolean } = {},
) =>
  prisma.$transaction(async (tx) => {
    const access = await getProjectAccess(
      tx,
      userId,
      organizationId,
      projectId,
    );
    assertProjectPermission(access, permission, options);
    return operation(tx, access);
  });

// Prisma filter for projects a user may see, given their organization role.
export const visibleProjectsWhere = (
  userId: string,
  orgRole: OrganizationRole,
): Prisma.ProjectWhereInput =>
  orgRole === "OWNER" || orgRole === "ADMIN"
    ? {}
    : {
        OR: [{ visibility: "ORGANIZATION" }, { members: { some: { userId } } }],
      };
