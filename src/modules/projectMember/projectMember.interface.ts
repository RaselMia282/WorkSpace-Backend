import type { z } from "zod";
import type {
  addProjectMemberSchema,
  projectMemberListSchema,
  updateProjectMemberSchema,
} from "./projectMember.validation";

export type IAddProjectMember = z.infer<typeof addProjectMemberSchema>;
export type IUpdateProjectMember = z.infer<typeof updateProjectMemberSchema>;
export type IProjectMemberList = z.infer<typeof projectMemberListSchema>;
