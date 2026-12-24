import z from "zod";
import { paginationQuery } from "../../utils/pagination";
import { taskParamsSchema } from "../task/task.validation";

export const commentParamsSchema = taskParamsSchema.extend({
  commentId: z.uuid(),
});

export const commentBodySchema = z.strictObject({
  content: z.string().trim().min(1, "Comment cannot be empty").max(5000),
});

export const commentListSchema = z.strictObject({
  ...paginationQuery,
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
