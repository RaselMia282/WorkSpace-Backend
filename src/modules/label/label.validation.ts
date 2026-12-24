import z from "zod";
import { paginationQuery } from "../../utils/pagination";
import { organizationParamsSchema } from "../organization/organization.validation";
import { taskParamsSchema } from "../task/task.validation";

export const labelParamsSchema = organizationParamsSchema.extend({
  labelId: z.uuid(),
});

export const taskLabelParamsSchema = taskParamsSchema.extend({
  labelId: z.uuid(),
});

const labelFields = {
  name: z.string().trim().min(1).max(50),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a hex value like #FF5733")
    .transform((value) => value.toUpperCase()),
};

export const createLabelSchema = z.strictObject(labelFields);

export const updateLabelSchema = z
  .strictObject(labelFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field");

export const labelListSchema = z.strictObject({
  ...paginationQuery,
  limit: z.coerce.number().int().positive().max(100).default(100),
  search: z.string().trim().max(50).optional(),
});

export const attachLabelsSchema = z.strictObject({
  labelIds: z.array(z.uuid()).min(1).max(20),
});
