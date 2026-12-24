import { prisma } from "../lib/prisma";
import { notifyUsers } from "../modules/notification/notification.service";

const DAY = 24 * 60 * 60 * 1000;

/**
 * TASK_DEADLINE notifications (PRD 4.15): remind assignees of open tasks that
 * are due within the next 24 hours, at most once per task and user per day.
 */
export const runDeadlineReminders = async (now = new Date()) => {
  const tasks = await prisma.task.findMany({
    where: {
      archivedAt: null,
      status: { not: "DONE" },
      dueDate: { gte: now, lte: new Date(now.getTime() + DAY) },
      project: { archivedAt: null, organization: { deletedAt: null } },
      assignees: { some: {} },
    },
    select: {
      id: true,
      organizationId: true,
      title: true,
      dueDate: true,
      assignees: { select: { userId: true } },
    },
    take: 1000,
  });

  let sent = 0;
  for (const task of tasks) {
    const recent = await prisma.notification.findMany({
      where: {
        type: "TASK_DEADLINE",
        entityId: task.id,
        createdAt: { gte: new Date(now.getTime() - DAY) },
      },
      select: { userId: true },
    });
    const reminded = new Set(recent.map(({ userId }) => userId));
    const userIds = task.assignees
      .map(({ userId }) => userId)
      .filter((id) => !reminded.has(id));
    if (!userIds.length) continue;
    const created = await notifyUsers({
      organizationId: task.organizationId,
      userIds,
      type: "TASK_DEADLINE",
      title: "Task due soon",
      message: `"${task.title}" is due ${task.dueDate!.toISOString()}`,
      entityType: "TASK",
      entityId: task.id,
    });
    sent += created.length;
  }
  return { tasksChecked: tasks.length, notificationsSent: sent };
};

export const startDeadlineReminderJob = () => {
  const minutes = Number(process.env.DEADLINE_CHECK_INTERVAL_MINUTES) || 60;
  const run = () =>
    runDeadlineReminders().catch((error: unknown) =>
      console.error("Deadline reminder job failed:", error),
    );
  setTimeout(run, 10_000).unref();
  return setInterval(run, minutes * 60 * 1000).unref();
};
