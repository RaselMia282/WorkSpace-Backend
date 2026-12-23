import z from "zod";

export const paginationQuery = {
  page: z.coerce.number().int().positive().max(1000000).default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
};

export const paginationSchema = z.strictObject(paginationQuery);
export type IPagination = z.infer<typeof paginationSchema>;

export const toSkipTake = ({ page, limit }: IPagination) => ({
  skip: (page - 1) * limit,
  take: limit,
});

export const buildPagination = (
  { page, limit }: IPagination,
  total: number,
) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });

// Query strings arrive as text: accept "true"/"false" for boolean filters.
export const booleanQuery = z
  .enum(["true", "false"])
  .transform((value) => value === "true");
