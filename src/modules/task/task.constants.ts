import type { TaskStatus } from "../../generated/prisma/enums";

export const TASK_STATUSES: TaskStatus[] = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "BLOCKED",
  "DONE",
];

/**
 * Allowed status changes (PRD 7.4). Work must be picked up before it can be
 * finished: BACKLOG and BLOCKED tasks cannot jump straight to DONE.
 */
export const STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  BACKLOG: ["TODO", "IN_PROGRESS", "BLOCKED"],
  TODO: ["BACKLOG", "IN_PROGRESS", "BLOCKED", "DONE"],
  IN_PROGRESS: ["TODO", "IN_REVIEW", "BLOCKED", "DONE"],
  IN_REVIEW: ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"],
  BLOCKED: ["BACKLOG", "TODO", "IN_PROGRESS"],
  DONE: ["TODO", "IN_PROGRESS", "IN_REVIEW"],
};
