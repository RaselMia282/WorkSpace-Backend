import z from "zod";
import { organizationParamsSchema } from "../organization/organization.validation";

export const invitationParamsSchema = organizationParamsSchema.extend({
  invitationId: z.uuid(),
});

export const sendInvitationSchema = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(150),
  role: z.enum(["ADMIN", "MEMBER"]),
});

export const acceptInvitationSchema = z.strictObject({
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid invitation token"),
});
