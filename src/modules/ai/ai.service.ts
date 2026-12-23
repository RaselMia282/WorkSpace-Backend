import type { ZodType } from "zod";
import { Prisma } from "../../generated/prisma/client";
import type { AIFeatureType } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { assertOrgRole, orgRoles } from "../organization/organization.access";
import {
  assertProjectPermission,
  getProjectAccess,
  withProjectAccess,
} from "../project/project.access";
import { lockProject } from "../task/task.access";
import type {
  IApplyBreakdown,
  IGenerationList,
  IProjectBreakdownInput,
  ITaskDescriptionInput,
} from "./ai.interface";
import {
  assertAiConfigured,
  generateCompletion,
  parseJsonContent,
} from "./ai.provider";
import {
  mockProjectBreakdown,
  mockTaskDescription,
  projectBreakdownPrompt,
  taskDescriptionPrompt,
} from "./ai.prompts";
import {
  projectBreakdownOutputSchema,
  taskDescriptionOutputSchema,
} from "./ai.validation";

const RATE_LIMIT = Number(process.env.AI_RATE_LIMIT_PER_HOUR) || 20;
const HOUR = 60 * 60 * 1000;

const generationSelect = {
  id: true,
  organizationId: true,
  userId: true,
  feature: true,
  input: true,
  output: true,
  provider: true,
  model: true,
  status: true,
  errorMessage: true,
  createdAt: true,
} satisfies Prisma.AIGenerationSelect;

// PRD 7.6: AI requests are rate limited per user (counted from the AIGeneration log).
const assertWithinRateLimit = async (userId: string) => {
  const since = new Date(Date.now() - HOUR);
  const used = await prisma.aIGeneration.count({
    where: { userId, createdAt: { gte: since } },
  });
  if (used >= RATE_LIMIT) {
    const oldest = await prisma.aIGeneration.findFirst({
      where: { userId, createdAt: { gte: since } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const retryMinutes = oldest
      ? Math.ceil((oldest.createdAt.getTime() + HOUR - Date.now()) / 60000)
      : 60;
    throw new ApiError(
      429,
      "AI_RATE_LIMITED",
      `AI limit of ${RATE_LIMIT} requests per hour reached. Try again in ${retryMinutes} minute(s)`,
    );
  }
};

/** Log the request, call the provider, validate the JSON and record the outcome. */
const runGeneration = async <T>(args: {
  userId: string;
  organizationId: string;
  feature: AIFeatureType;
  input: Record<string, unknown>;
  messages: Parameters<typeof generateCompletion>[0];
  mock: () => unknown;
  schema: ZodType<T>;
}) => {
  assertAiConfigured();
  await assertWithinRateLimit(args.userId);
  const generation = await prisma.aIGeneration.create({
    data: {
      organizationId: args.organizationId,
      userId: args.userId,
      feature: args.feature,
      input: args.input as Prisma.InputJsonValue,
      provider: process.env.AI_PROVIDER || "openrouter",
      status: "PENDING",
    },
    select: { id: true },
  });
  try {
    const result = await generateCompletion(args.messages, args.mock);
    const parsed = args.schema.safeParse(parseJsonContent(result.content));
    if (!parsed.success) {
      throw new Error(
        `AI response did not match the expected format: ${parsed.error.issues[0]?.message}`,
      );
    }
    await prisma.aIGeneration.update({
      where: { id: generation.id },
      data: {
        status: "SUCCESS",
        provider: result.provider,
        model: result.model,
        output: parsed.data as Prisma.InputJsonValue,
      },
    });
    return {
      generationId: generation.id,
      provider: result.provider,
      model: result.model,
      suggestion: parsed.data,
      // PRD 7.6: suggestions are never saved automatically.
      note: "AI output is a suggestion. Review and edit it before saving.",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown AI error";
    await prisma.aIGeneration.update({
      where: { id: generation.id },
      data: { status: "FAILED", errorMessage: message.slice(0, 1000) },
    });
    console.error("AI generation failed:", message);
    throw new ApiError(
      502,
      "AI_GENERATION_FAILED",
      "The AI provider could not generate a valid suggestion. Please try again",
    );
  }
};

// PRD 8.1: AI Task Description Generator.
const generateTaskDescription = async (
  userId: string,
  organizationId: string,
  input: ITaskDescriptionInput,
) => {
  const access = await getProjectAccess(
    prisma,
    userId,
    organizationId,
    input.projectId,
  );
  assertProjectPermission(access, "contribute");
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: input.projectId },
    select: { name: true, description: true },
  });
  return runGeneration({
    userId,
    organizationId,
    feature: "TASK_DESCRIPTION",
    input: { ...input },
    messages: taskDescriptionPrompt({
      title: input.title,
      instructions: input.instructions,
      project,
    }),
    mock: () => mockTaskDescription(input.title),
    schema: taskDescriptionOutputSchema,
  });
};

// PRD 8.2: AI Project Breakdown Planner.
const generateProjectBreakdown = async (
  userId: string,
  organizationId: string,
  input: IProjectBreakdownInput,
) => {
  await assertOrgRole(prisma, userId, organizationId, orgRoles.read);
  if (input.projectId) {
    const access = await getProjectAccess(
      prisma,
      userId,
      organizationId,
      input.projectId,
    );
    assertProjectPermission(access, "manage");
  }
  const today = new Date();
  return runGeneration({
    userId,
    organizationId,
    feature: "PROJECT_BREAKDOWN",
    input: {
      ...input,
      startDate: input.startDate?.toISOString(),
      deadline: input.deadline.toISOString(),
    },
    messages: projectBreakdownPrompt(input, today),
    mock: () => mockProjectBreakdown(input, today),
    schema: projectBreakdownOutputSchema,
  });
};

// Users approve (and may edit) the plan; only then are milestones and tasks created.
const applyProjectBreakdown = async (
  userId: string,
  organizationId: string,
  payload: IApplyBreakdown,
) => {
  const generation = await prisma.aIGeneration.findFirst({
    where: {
      id: payload.generationId,
      organizationId,
      userId,
      feature: "PROJECT_BREAKDOWN",
      status: "SUCCESS",
    },
    select: { id: true },
  });
  if (!generation) {
    throw new ApiError(
      404,
      "GENERATION_NOT_FOUND",
      "No successful project breakdown with this id",
    );
  }

  const result = await withProjectAccess(
    userId,
    organizationId,
    payload.projectId,
    "manage",
    async (tx) => {
      const applied = await tx.activityLog.findFirst({
        where: {
          organizationId,
          action: "ai.breakdown_applied",
          metadata: { path: ["generationId"], equals: payload.generationId },
        },
        select: { id: true },
      });
      if (applied)
        throw new ApiError(
          409,
          "PLAN_ALREADY_APPLIED",
          "This plan has already been applied",
        );

      await lockProject(tx, payload.projectId);
      const last = await tx.task.aggregate({
        where: {
          projectId: payload.projectId,
          status: "TODO",
          parentTaskId: null,
          archivedAt: null,
        },
        _max: { position: true },
      });
      let position = (last._max.position ?? -1) + 1;
      const milestones: { id: string; name: string }[] = [];
      let taskCount = 0;

      for (const phase of payload.phases) {
        let milestoneId: string | null = null;
        if (payload.createMilestones) {
          const deadlines = phase.tasks
            .map((task) => task.suggestedDeadline?.getTime())
            .filter((time): time is number => typeof time === "number");
          const milestone = await tx.milestone.create({
            data: {
              organizationId,
              projectId: payload.projectId,
              name: phase.name,
              description: phase.description || null,
              dueDate: deadlines.length
                ? new Date(Math.max(...deadlines))
                : null,
              createdById: userId,
            },
            select: { id: true, name: true },
          });
          milestones.push(milestone);
          milestoneId = milestone.id;
        }
        await tx.task.createMany({
          data: phase.tasks.map((task) => ({
            organizationId,
            projectId: payload.projectId,
            milestoneId,
            title: task.title,
            description: task.description || null,
            priority: task.priority,
            status: "TODO" as const,
            dueDate: task.suggestedDeadline ?? null,
            position: position++,
            createdById: userId,
          })),
        });
        taskCount += phase.tasks.length;
      }

      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "PROJECT",
        entityId: payload.projectId,
        action: "ai.breakdown_applied",
        metadata: {
          projectId: payload.projectId,
          generationId: payload.generationId,
          milestones: milestones.length,
          tasks: taskCount,
        },
      });
      return {
        projectId: payload.projectId,
        milestonesCreated: milestones,
        tasksCreated: taskCount,
      };
    },
  );
  emitToProject(payload.projectId, "board:refresh", {
    reason: "ai.breakdown_applied",
  });
  return result;
};

const listMyGenerations = async (
  userId: string,
  organizationId: string,
  query: IGenerationList,
) => {
  await assertOrgRole(prisma, userId, organizationId, orgRoles.read);
  const where: Prisma.AIGenerationWhereInput = {
    organizationId,
    userId,
    feature: query.feature,
  };
  const [data, total] = await prisma.$transaction([
    prisma.aIGeneration.findMany({
      where,
      select: generationSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.aIGeneration.count({ where }),
  ]);
  const since = new Date(Date.now() - HOUR);
  const usedThisHour = await prisma.aIGeneration.count({
    where: { userId, createdAt: { gte: since } },
  });
  return {
    data: {
      generations: data,
      usage: { usedThisHour, limitPerHour: RATE_LIMIT },
    },
    pagination: buildPagination(query, total),
  };
};

const getGeneration = async (
  userId: string,
  organizationId: string,
  generationId: string,
) => {
  await assertOrgRole(prisma, userId, organizationId, orgRoles.read);
  const generation = await prisma.aIGeneration.findFirst({
    where: { id: generationId, organizationId, userId },
    select: generationSelect,
  });
  if (!generation)
    throw new ApiError(404, "GENERATION_NOT_FOUND", "AI generation not found");
  return generation;
};

export const aiService = {
  generateTaskDescription,
  generateProjectBreakdown,
  applyProjectBreakdown,
  listMyGenerations,
  getGeneration,
};
