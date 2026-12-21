import { z } from "zod";

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const organizationIdParamSchema = z.object({
  organizationId: z.string().uuid("Invalid organizationId"),
});

export const workspaceIdParamSchema = z.object({
  organizationId: z.string().uuid("Invalid organizationId"),
  workspaceId: z.string().uuid("Invalid workspaceId"),
});

export const createWorkspaceSchema = z.object({
  params: organizationIdParamSchema,
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, "Workspace name must be at least 2 characters")
      .max(100, "Workspace name must be at most 100 characters"),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "Slug must be at least 2 characters")
      .max(100, "Slug must be at most 100 characters")
      .regex(slugRegex, "Slug can only contain lowercase letters, numbers, and hyphens")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description must be at most 500 characters")
      .optional()
      .nullable(),
  }),
});

export const updateWorkspaceSchema = z.object({
  params: workspaceIdParamSchema,
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, "Workspace name must be at least 2 characters")
        .max(100, "Workspace name must be at most 100 characters")
        .optional(),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, "Slug must be at least 2 characters")
        .max(100, "Slug must be at most 100 characters")
        .regex(slugRegex, "Slug can only contain lowercase letters, numbers, and hyphens")
        .optional(),
      description: z
        .string()
        .trim()
        .max(500, "Description must be at most 500 characters")
        .optional()
        .nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided for update",
    }),
});

export const listWorkspacesQuerySchema = z.object({
  params: organizationIdParamSchema,
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    includeArchived: z
      .enum(["true", "false"])
      .optional()
      .transform((val) => val === "true"),
  }),
});

