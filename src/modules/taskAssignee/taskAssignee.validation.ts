import z from "zod";
import { taskParamsSchema } from "../task/task.validation";

export const assignUsersSchema = z.strictObject({
  userIds: z.array(z.uuid()).min(1).max(20),
});

export const assigneeParamsSchema = taskParamsSchema.extend({
  userId: z.uuid(),
});
