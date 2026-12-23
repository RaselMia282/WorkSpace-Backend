import type { z } from "zod";
import type { notificationQuerySchema } from "./notification.validation";

export type INotificationQuery = z.infer<typeof notificationQuerySchema>;
