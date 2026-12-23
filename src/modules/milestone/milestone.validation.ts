import z from "zod";
import { MilestoneStatus } from "../../generated/prisma/enums";
import { paginationQuery } from "../../utils/pagination";
import { projectParamsSchema } from "../project/project.validation";

export const milestoneParamsSchema = projectParamsSchema.extend({
  milestoneId: z.uuid(),
});

const milestoneFields = {
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(5000).nullish(),
  status: z.enum(MilestoneStatus).optional(),
  dueDate: z.coerce.date().nullish(),
};

export const createMilestoneSchema = z.strictObject(milestoneFields);

export const updateMilestoneSchema = z
  .strictObject(milestoneFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field");

export const milestoneListSchema = z.strictObject({
  ...paginationQuery,
  status: z.enum(MilestoneStatus).optional(),
});
