import z from "zod";
import { AIFeatureType, TaskPriority } from "../../generated/prisma/enums";
import { paginationQuery } from "../../utils/pagination";
import { organizationParamsSchema } from "../organization/organization.validation";

export const generationParamsSchema = organizationParamsSchema.extend({
  generationId: z.uuid(),
});

// PRD 8.1 input: task title, project context and optional instructions.
export const taskDescriptionSchema = z.strictObject({
  projectId: z.uuid(),
  title: z.string().trim().min(3).max(200),
  instructions: z.string().trim().max(1000).optional(),
});

// PRD 8.2 input: project name, description, deadline and optional team size.
export const projectBreakdownSchema = z
  .strictObject({
    projectId: z.uuid().optional(),
    projectName: z.string().trim().min(2).max(150),
    projectDescription: z.string().trim().min(10).max(4000),
    startDate: z.coerce.date().optional(),
    deadline: z.coerce.date(),
    teamSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .refine((body) => !body.startDate || body.deadline > body.startDate, {
    message: "deadline must be after startDate",
    path: ["deadline"],
  });

// What the model must return. The same shapes validate the user-approved plan.
export const taskDescriptionOutputSchema = z.object({
  description: z.string().min(1).max(5000),
  expectedResult: z.string().min(1).max(2000),
  acceptanceCriteria: z.array(z.string().min(1).max(500)).min(1).max(15),
  checklist: z.array(z.string().min(1).max(300)).min(1).max(20),
});

const plannedTask = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(""),
  priority: z.enum(TaskPriority).default("MEDIUM"),
  suggestedDeadline: z.coerce.date().nullish(),
});

export const projectBreakdownOutputSchema = z.object({
  phases: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(150),
        description: z.string().trim().max(2000).default(""),
        tasks: z.array(plannedTask).min(1).max(30),
      }),
    )
    .min(1)
    .max(15),
});

export const applyBreakdownSchema = z
  .strictObject({
    generationId: z.uuid(),
    projectId: z.uuid(),
    createMilestones: z.boolean().default(true),
    phases: projectBreakdownOutputSchema.shape.phases,
  })
  .refine(
    (body) =>
      body.phases.reduce((sum, phase) => sum + phase.tasks.length, 0) <= 150,
    "A plan can create at most 150 tasks",
  );

export const generationListSchema = z.strictObject({
  ...paginationQuery,
  feature: z.enum(AIFeatureType).optional(),
});
