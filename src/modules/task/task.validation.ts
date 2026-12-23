import z from "zod";
import { TaskPriority, TaskStatus } from "../../generated/prisma/enums";
import { booleanQuery, paginationQuery } from "../../utils/pagination";
import { organizationParamsSchema } from "../organization/organization.validation";

export const taskParamsSchema = organizationParamsSchema.extend({
  taskId: z.uuid(),
});

const optionalDate = z.coerce.date().nullish();
const dateOrder = (body: { startDate?: Date | null; dueDate?: Date | null }) =>
  !body.startDate || !body.dueDate || body.dueDate >= body.startDate;
const dateOrderIssue = {
  message: "dueDate must be on or after startDate",
  path: ["dueDate"],
};
const uuidList = z.array(z.uuid()).max(20);

const taskFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20000).nullish(),
  status: z.enum(TaskStatus).optional(),
  priority: z.enum(TaskPriority).optional(),
  milestoneId: z.uuid().nullish(),
  parentTaskId: z.uuid().nullish(),
  startDate: optionalDate,
  dueDate: optionalDate,
};

export const createTaskSchema = z
  .strictObject({
    ...taskFields,
    assigneeIds: uuidList.optional(),
    labelIds: uuidList.optional(),
  })
  .refine(dateOrder, dateOrderIssue);

export const updateTaskSchema = z
  .strictObject(taskFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field")
  .refine(dateOrder, dateOrderIssue);

export const moveTaskSchema = z.strictObject({
  status: z.enum(TaskStatus).optional(),
  // Zero-based index in the target column; larger values append.
  position: z.coerce.number().int().min(0).max(100000),
});

// ?status=TODO,IN_PROGRESS or repeated ?status=TODO&status=DONE
const enumList = <T extends Record<string, string>>(values: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string"
        ? value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : value,
    z.array(z.enum(values)).min(1),
  );

const taskFilters = {
  status: enumList(TaskStatus).optional(),
  priority: enumList(TaskPriority).optional(),
  milestoneId: z.uuid().optional(),
  assigneeId: z.union([z.uuid(), z.literal("me")]).optional(),
  labelId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  dueFrom: z.coerce.date().optional(),
  dueTo: z.coerce.date().optional(),
  overdue: booleanQuery.optional(),
};

export const taskListSchema = z.strictObject({
  ...paginationQuery,
  ...taskFilters,
  parentTaskId: z.uuid().optional(),
  topLevel: booleanQuery.optional(),
  includeArchived: booleanQuery.optional(),
  sortBy: z
    .enum([
      "position",
      "createdAt",
      "updatedAt",
      "dueDate",
      "priority",
      "title",
    ])
    .default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const boardQuerySchema = z.strictObject({
  priority: taskFilters.priority,
  milestoneId: taskFilters.milestoneId,
  assigneeId: taskFilters.assigneeId,
  labelId: taskFilters.labelId,
  search: taskFilters.search,
});

export const myTasksQuerySchema = z.strictObject({
  ...paginationQuery,
  status: taskFilters.status,
  priority: taskFilters.priority,
  projectId: z.uuid().optional(),
  overdue: taskFilters.overdue,
  dueFrom: taskFilters.dueFrom,
  dueTo: taskFilters.dueTo,
  includeDone: booleanQuery.default(false),
});

export const subtaskListSchema = z.strictObject({ ...paginationQuery });
