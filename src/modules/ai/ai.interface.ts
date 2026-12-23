import type { z } from "zod";
import type {
  applyBreakdownSchema,
  generationListSchema,
  projectBreakdownOutputSchema,
  projectBreakdownSchema,
  taskDescriptionOutputSchema,
  taskDescriptionSchema,
} from "./ai.validation";

export type ITaskDescriptionInput = z.infer<typeof taskDescriptionSchema>;
export type IProjectBreakdownInput = z.infer<typeof projectBreakdownSchema>;
export type ITaskDescriptionOutput = z.infer<
  typeof taskDescriptionOutputSchema
>;
export type IProjectBreakdownOutput = z.infer<
  typeof projectBreakdownOutputSchema
>;
export type IApplyBreakdown = z.infer<typeof applyBreakdownSchema>;
export type IGenerationList = z.infer<typeof generationListSchema>;

export interface IChatMessage {
  role: "system" | "user";
  content: string;
}
