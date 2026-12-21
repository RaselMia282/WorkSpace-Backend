export interface WorkspaceRecord {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}

export interface CreateWorkspaceInput {
  organizationId: string;
  createdById: string;
  name: string;
  slug?: string;
  description?: string | null;
}

export interface UpdateWorkspaceInput {
  organizationId: string;
  workspaceId: string;
  name?: string;
  slug?: string;
  description?: string | null;
}

export interface ListWorkspacesQuery {
  organizationId: string;
  page: number;
  limit: number;
  includeArchived?: boolean;
}

export interface WorkspacePaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedWorkspacesResult {
  items: WorkspaceRecord[];
  pagination: WorkspacePaginationMeta;
}
