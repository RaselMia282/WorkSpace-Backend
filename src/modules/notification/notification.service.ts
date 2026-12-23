import { Prisma } from "../../generated/prisma/client";
import type {
  EntityType,
  NotificationType,
} from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { emitToUser } from "../../lib/socket";
import { ApiError } from "../../utils/apiError";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import type { INotificationQuery } from "./notification.interface";

export interface INotify {
  organizationId: string;
  userIds: string[];
  type: NotificationType;
  title: string;
  message: string;
  entityType?: EntityType;
  entityId?: string;
  // The user who caused the event is never notified about it.
  actorId?: string | null;
}

const notificationSelect = {
  id: true,
  organizationId: true,
  type: true,
  title: true,
  message: true,
  entityType: true,
  entityId: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

/**
 * Store notifications and push them over Socket.IO.
 * Call after the main transaction commits. Failures are logged, never thrown,
 * so a notification problem cannot undo the user's action.
 */
export const notifyUsers = async (input: INotify) => {
  const userIds = [...new Set(input.userIds)].filter(
    (id) => id !== input.actorId,
  );
  if (!userIds.length) return [];
  try {
    const created = await prisma.notification.createManyAndReturn({
      data: userIds.map((userId) => ({
        organizationId: input.organizationId,
        userId,
        type: input.type,
        title: input.title,
        message: input.message,
        entityType: input.entityType,
        entityId: input.entityId,
      })),
      select: { ...notificationSelect, userId: true },
    });
    for (const { userId, ...notification } of created) {
      emitToUser(userId, "notification:new", notification);
    }
    return created;
  } catch (error) {
    console.error("Failed to create notifications:", error);
    return [];
  }
};

const listMyNotifications = async (
  userId: string,
  query: INotificationQuery,
) => {
  const where: Prisma.NotificationWhereInput = {
    userId,
    organizationId: query.organizationId,
    type: query.type,
    ...(query.unread !== undefined && {
      readAt: query.unread ? null : { not: null },
    }),
  };
  const [data, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      select: notificationSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({
      where: { userId, organizationId: query.organizationId, readAt: null },
    }),
  ]);
  return {
    data: { notifications: data, unreadCount },
    pagination: buildPagination(query, total),
  };
};

const getUnreadCount = async (userId: string, organizationId?: string) => {
  const unreadCount = await prisma.notification.count({
    where: { userId, organizationId, readAt: null },
  });
  return { unreadCount };
};

const markAsRead = async (userId: string, notificationId: string) => {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true, readAt: true },
  });
  if (!notification) {
    throw new ApiError(
      404,
      "NOTIFICATION_NOT_FOUND",
      "Notification not found",
    );
  }
  return prisma.notification.update({
    where: { id: notification.id },
    data: { readAt: notification.readAt ?? new Date() },
    select: notificationSelect,
  });
};

const markAllAsRead = async (userId: string, organizationId?: string) => {
  const { count } = await prisma.notification.updateMany({
    where: { userId, organizationId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updated: count };
};

const deleteNotification = async (userId: string, notificationId: string) => {
  const { count } = await prisma.notification.deleteMany({
    where: { id: notificationId, userId },
  });
  if (!count) {
    throw new ApiError(
      404,
      "NOTIFICATION_NOT_FOUND",
      "Notification not found",
    );
  }
  return { id: notificationId };
};

export const notificationService = {
  listMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
};
