import z from "zod";

export const organizationParamsSchema = z.strictObject({
  organizationId: z.uuid(),
});

export const createOrganizationSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  slug: z
    .string()
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .max(100)
    .regex(
      /^[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:-[\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*$/u,
      "Invalid slug",
    )
    .optional(),
  description: z.string().trim().max(2000).nullish(),
  logoUrl: z.httpUrl().max(2048).nullish(),
});

export const updateOrganizationSchema = createOrganizationSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field");

export const transferOwnerSchema = z.strictObject({
  newOwnerId: z.uuid(),
});

export const organizationListSchema = z.strictObject({
  page: z.coerce.number().int().positive().max(1000000).default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
