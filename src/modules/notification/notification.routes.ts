import { Router } from "express";
import { auth } from "../auth/auth.middlewate";
import { notificationController as controller } from "./notification.controller";

// Notifications belong to the signed-in user; every query is scoped by userId.
const router = Router();
router.use(auth());
router.get("/", controller.listMyNotifications);
router.get("/unread-count", controller.getUnreadCount);
router.patch("/read-all", controller.markAllAsRead);
router.patch("/:notificationId/read", controller.markAsRead);
router.delete("/:notificationId", controller.deleteNotification);

export const notificationRoutes = router;
