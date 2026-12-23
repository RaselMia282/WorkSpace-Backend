import type { z } from "zod";
import type { activityLogQuerySchema } from "./activityLog.validation";

export type IActivityLogQuery = z.infer<typeof activityLogQuerySchema>;
