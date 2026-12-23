import z from "zod";
import { ProjectStatus } from "../../generated/prisma/enums";
import { paginationQuery } from "../../utils/pagination";

export const dashboardQuerySchema = z.strictObject({
  workspaceId: z.uuid().optional(),
  trendDays: z.coerce.number().int().min(7).max(90).default(14),
});

export const projectAnalyticsQuerySchema = z.strictObject({
  weeks: z.coerce.number().int().min(2).max(26).default(8),
});

export const projectReportQuerySchema = z.strictObject({
  ...paginationQuery,
  workspaceId: z.uuid().optional(),
  status: z.enum(ProjectStatus).optional(),
});
