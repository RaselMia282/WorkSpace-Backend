import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { notificationService as service } from "./notification.service";
import {
  notificationParamsSchema,
  notificationQuerySchema,
  notificationScopeSchema,
} from "./notification.validation";

const listMyNotifications: RequestHandler = async (req, res) => {
  const query = notificationQuerySchema.parse(req.query);
  const result = await service.listMyNotifications(req.user.id, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Notifications retrieved successfully",
    ...result,
  });
};

const getUnreadCount: RequestHandler = async (req, res) => {
  const { organizationId } = notificationScopeSchema.parse(req.query);
  const data = await service.getUnreadCount(req.user.id, organizationId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Unread count retrieved successfully",
    data,
  });
};

const markAsRead: RequestHandler = async (req, res) => {
  const { notificationId } = notificationParamsSchema.parse(req.params);
  const data = await service.markAsRead(req.user.id, notificationId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Notification marked as read",
    data,
  });
};

const markAllAsRead: RequestHandler = async (req, res) => {
  const { organizationId } = notificationScopeSchema.parse(req.body ?? {});
  const data = await service.markAllAsRead(req.user.id, organizationId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Notifications marked as read",
    data,
  });
};

const deleteNotification: RequestHandler = async (req, res) => {
  const { notificationId } = notificationParamsSchema.parse(req.params);
  const data = await service.deleteNotification(req.user.id, notificationId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Notification deleted",
    data,
  });
};

export const notificationController = {
  listMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
};
