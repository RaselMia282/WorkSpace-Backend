import z from "zod";
import { NotificationType } from "../../generated/prisma/enums";
import { booleanQuery, paginationQuery } from "../../utils/pagination";

export const notificationQuerySchema = z.strictObject({
  ...paginationQuery,
  organizationId: z.uuid().optional(),
  type: z.enum(NotificationType).optional(),
  unread: booleanQuery.optional(),
});

export const notificationScopeSchema = z.strictObject({
  organizationId: z.uuid().optional(),
});

export const notificationParamsSchema = z.strictObject({
  notificationId: z.uuid(),
});
