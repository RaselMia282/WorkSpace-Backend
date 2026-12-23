import z from "zod";
import { EntityType } from "../../generated/prisma/enums";
import { paginationQuery } from "../../utils/pagination";

export const activityLogQuerySchema = z.strictObject({
  ...paginationQuery,
  entityType: z.enum(EntityType).optional(),
  entityId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  action: z.string().trim().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
