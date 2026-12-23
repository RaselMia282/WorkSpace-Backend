import z from "zod";
import { paginationQuery } from "../../utils/pagination";
import { taskParamsSchema } from "../task/task.validation";

export const attachmentParamsSchema = taskParamsSchema.extend({
  attachmentId: z.uuid(),
});

export const attachmentListSchema = z.strictObject({ ...paginationQuery });
