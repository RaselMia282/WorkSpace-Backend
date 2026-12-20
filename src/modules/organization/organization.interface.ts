import type { z } from "zod";
import type {
  createOrganizationSchema,
  organizationListSchema,
} from "./organization.validation";

export type ICreateOrganization = z.infer<typeof createOrganizationSchema>;
export type IOrganizationList = z.infer<typeof organizationListSchema>;
