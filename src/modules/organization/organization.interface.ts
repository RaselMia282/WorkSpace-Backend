import type { z } from "zod";
import type {
  createOrganizationSchema,
  organizationListSchema,
  transferOwnerSchema,
  updateOrganizationSchema,
} from "./organization.validation";

export type ICreateOrganization = z.infer<typeof createOrganizationSchema>;
export type IUpdateOrganization = z.infer<typeof updateOrganizationSchema>;
export type ITransferOwner = z.infer<typeof transferOwnerSchema>;
export type IOrganizationList = z.infer<typeof organizationListSchema>;
