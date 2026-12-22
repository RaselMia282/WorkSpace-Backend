import type { z } from "zod";
import type {
  acceptInvitationSchema,
  sendInvitationSchema,
} from "./organizationInvitation.validation";

export type ISendInvitation = z.infer<typeof sendInvitationSchema>;
export type IAcceptInvitation = z.infer<typeof acceptInvitationSchema>;
