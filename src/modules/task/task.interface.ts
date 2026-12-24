import type { z } from "zod";
import type {
  boardQuerySchema,
  createTaskSchema,
  moveTaskSchema,
  myTasksQuerySchema,
  taskListSchema,
  updateTaskSchema,
} from "./task.validation";

export type ICreateTask = z.infer<typeof createTaskSchema>;
export type IUpdateTask = z.infer<typeof updateTaskSchema>;
export type IMoveTask = z.infer<typeof moveTaskSchema>;
export type ITaskList = z.infer<typeof taskListSchema>;
export type IBoardQuery = z.infer<typeof boardQuerySchema>;
export type IMyTasksQuery = z.infer<typeof myTasksQuerySchema>;
