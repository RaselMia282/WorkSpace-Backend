import z from "zod";
import { ProjectMemberRole } from "../../generated/prisma/enums";
import { paginationQuery } from "../../utils/pagination";
import { projectParamsSchema } from "../project/project.validation";

export const projectMemberParamsSchema = projectParamsSchema.extend({
  memberId: z.uuid(),
});

export const addProjectMemberSchema = z.strictObject({
  userId: z.uuid(),
  role: z.enum(ProjectMemberRole).default("MEMBER"),
});

export const updateProjectMemberSchema = z.strictObject({
  role: z.enum(ProjectMemberRole),
});

export const projectMemberListSchema = z.strictObject({
  ...paginationQuery,
  role: z.enum(ProjectMemberRole).optional(),
});
