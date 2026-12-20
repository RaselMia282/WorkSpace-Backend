import type { z } from "zod";
import type {
  createOrganizationSchema,
} from "./organization.validation";

export type ICreateOrganization = z.infer<typeof createOrganizationSchema>;
