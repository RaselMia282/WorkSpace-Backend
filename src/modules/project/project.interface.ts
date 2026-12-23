import type { z } from "zod";
import type {
  createProjectSchema,
  projectListSchema,
  updateProjectSchema,
} from "./project.validation";

export type ICreateProject = z.infer<typeof createProjectSchema>;
export type IUpdateProject = z.infer<typeof updateProjectSchema>;
export type IProjectList = z.infer<typeof projectListSchema>;
