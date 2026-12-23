import type { z } from "zod";
import type {
  createMilestoneSchema,
  milestoneListSchema,
  updateMilestoneSchema,
} from "./milestone.validation";

export type ICreateMilestone = z.infer<typeof createMilestoneSchema>;
export type IUpdateMilestone = z.infer<typeof updateMilestoneSchema>;
export type IMilestoneList = z.infer<typeof milestoneListSchema>;
