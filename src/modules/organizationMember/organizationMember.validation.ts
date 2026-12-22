import z from "zod";
import { organizationParamsSchema } from "../organization/organization.validation";

export const memberParamsSchema = organizationParamsSchema.extend({
  memberId: z.uuid(),
});
export const changeRoleSchema = z.strictObject({
  role: z.enum(["ADMIN", "MEMBER"]),
});
export const changeStatusSchema = z.strictObject({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});
