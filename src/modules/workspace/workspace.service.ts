import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import { recordActivity } from "../activityLog/activityLog.service";

const logWorkspace = (
  workspace: { id: string; organizationId: string; name: string },
  actorId: string | null,
  action: string,
) =>
  recordActivity(prisma, {
    organizationId: workspace.organizationId,
    actorId,
    entityType: "WORKSPACE",
    entityId: workspace.id,
    action,
    metadata: { name: workspace.name },
  }).catch((error: unknown) =>
    console.error("Failed to record workspace activity:", error),
  );
import type {
  CreateWorkspaceInput,
  WorkspaceRecord,
} from "./workspace.interface";

const generateSlug = (value: string): string => {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
};

const createWorkspaceIntoDB = async (
  payload: CreateWorkspaceInput,
): Promise<WorkspaceRecord> => {
  const { organizationId, createdById, name, description } = payload;

  const slug = payload.slug ? generateSlug(payload.slug) : generateSlug(name);

  if (!slug) {
    throw new ApiError(
      400,
      "INVALID_SLUG",
      "Could not generate a valid slug from name",
    );
  }

  const existingWorkspace = await prisma.workspace.findUnique({
    where: {
      organizationId_slug: {
        organizationId,
        slug,
      },
    },
    select: { id: true },
  });

  if (existingWorkspace) {
    throw new ApiError(
      409,
      "SLUG_TAKEN",
      "A workspace with this slug already exists in the organization",
    );
  }

  const workspace = await prisma.workspace.create({
    data: {
      organizationId,
      createdById,
      name: name.trim(),
      slug,
      description: description ?? null,
    },
  });
  await logWorkspace(workspace, createdById, "workspace.created");

  return workspace;
};

const getSingleWorkspaceByIdIntoDB = async (
  organizationId: string,
  workspaceId: string,
): Promise<WorkspaceRecord> => {
  const workspace = await prisma.workspace.findFirst({
    where: {
      id: workspaceId,
      organizationId,
      archivedAt: null,
    },
  });

  if (!workspace) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  return workspace;
};

const getAllWorkspaceIntoDB = async (
  organizationId: string,
): Promise<WorkspaceRecord[]> => {
  const workspaces = await prisma.workspace.findMany({
    where: {
      organizationId,
      archivedAt: null,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return workspaces;
};

const updateWorkspaceIntoDB = async (
  organizationId: string,
  workspaceId: string,
  payload: Partial<{ name: string; slug: string; description: string }>,
  actorId: string | null = null,
) => {
  const existingWorkspace = await prisma.workspace.findFirst({
    where: {
      id: workspaceId,
      organizationId,
      archivedAt: null,
    },
  });

  if (!existingWorkspace) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  if (payload.slug && payload.slug !== existingWorkspace.slug) {
    const slugExists = await prisma.workspace.findFirst({
      where: {
        organizationId,
        slug: payload.slug,
        id: { not: workspaceId },
      },
    });

    if (slugExists) {
      throw new ApiError(
      409,
      "SLUG_TAKEN",
      "A workspace with this slug already exists",
    );
    }
  }

  const updatedWorkspace = await prisma.workspace.update({
    where: {
      id: workspaceId,
    },
    data: payload,
  });

  await logWorkspace(updatedWorkspace, actorId, "workspace.updated");
  return updatedWorkspace;
};

const deleteWorkspaceIntoDB = async (
  organizationId: string,
  workspaceId: string,
  actorId: string | null = null,
) => {
  const existingWorkspace = await prisma.workspace.findFirst({
    where: {
      id: workspaceId,
      organizationId,
      archivedAt: null,
    },
  });

  if (!existingWorkspace) {
    throw new ApiError(
      404,
      "WORKSPACE_NOT_FOUND",
      "Workspace not found or already archived",
    );
  }

  const archivedWorkspace = await prisma.workspace.update({
    where: {
      id: workspaceId,
    },
    data: {
      archivedAt: new Date(),
    },
  });

  await logWorkspace(archivedWorkspace, actorId, "workspace.archived");
  return archivedWorkspace;
};

export const workspaceService = {
  createWorkspaceIntoDB,
  getSingleWorkspaceByIdIntoDB,
  getAllWorkspaceIntoDB,
  updateWorkspaceIntoDB,
  deleteWorkspaceIntoDB,
};
