import type { z } from "zod";
import type {
  changeRoleSchema,
  changeStatusSchema,
} from "./organizationMember.validation";

export type IChangeRole = z.infer<typeof changeRoleSchema>;
export type IChangeStatus = z.infer<typeof changeStatusSchema>;
