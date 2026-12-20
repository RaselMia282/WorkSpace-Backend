import type { z } from "zod";
import type {
  createOrganizationSchema,
  organizationListSchema,
  updateOrganizationSchema,
} from "./organization.validation";

export type ICreateOrganization = z.infer<typeof createOrganizationSchema>;
export type IUpdateOrganization = z.infer<typeof updateOrganizationSchema>;
export type IOrganizationList = z.infer<typeof organizationListSchema>;
