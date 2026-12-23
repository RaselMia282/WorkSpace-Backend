import z from "zod";
import { ProjectStatus, ProjectVisibility } from "../../generated/prisma/enums";
import { booleanQuery, paginationQuery } from "../../utils/pagination";
import { organizationParamsSchema } from "../organization/organization.validation";

export const projectParamsSchema = organizationParamsSchema.extend({
  projectId: z.uuid(),
});

export const workspaceProjectParamsSchema = organizationParamsSchema.extend({
  workspaceId: z.uuid(),
});

const projectKey = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z][A-Z0-9]{1,9}$/,
    "Project key must be 2-10 letters or digits, starting with a letter",
  );

const optionalDate = z.coerce.date().nullish();

const dateOrder = (body: { startDate?: Date | null; dueDate?: Date | null }) =>
  !body.startDate || !body.dueDate || body.dueDate >= body.startDate;
const dateOrderIssue = {
  message: "dueDate must be on or after startDate",
  path: ["dueDate"],
};

const projectFields = {
  name: z.string().trim().min(2).max(150),
  projectKey: projectKey.optional(),
  description: z.string().trim().max(5000).nullish(),
  status: z.enum(ProjectStatus).optional(),
  visibility: z.enum(ProjectVisibility).optional(),
  startDate: optionalDate,
  dueDate: optionalDate,
};

export const createProjectSchema = z
  .strictObject(projectFields)
  .refine(dateOrder, dateOrderIssue);

export const updateProjectSchema = z
  .strictObject(projectFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field")
  .refine(dateOrder, dateOrderIssue);

export const projectListSchema = z.strictObject({
  ...paginationQuery,
  workspaceId: z.uuid().optional(),
  status: z.enum(ProjectStatus).optional(),
  visibility: z.enum(ProjectVisibility).optional(),
  search: z.string().trim().max(100).optional(),
  mine: booleanQuery.optional(),
  includeArchived: booleanQuery.optional(),
  sortBy: z
    .enum(["createdAt", "name", "dueDate", "updatedAt"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const projectActivityQuerySchema = z.strictObject(paginationQuery);
