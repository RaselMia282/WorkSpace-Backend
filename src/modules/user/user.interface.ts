import type { z } from "zod";
import type {
  changePasswordSchema,
  updateProfileSchema,
} from "./user.validation";

export type IUpdateProfile = z.infer<typeof updateProfileSchema>;
export type IChangePassword = z.infer<typeof changePasswordSchema>;
