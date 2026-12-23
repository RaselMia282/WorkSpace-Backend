import { Router } from "express";
import { auth } from "../auth/auth.middlewate";
import { userController } from "./user.controller";

const router = Router();
router.use(auth());
router.get("/me", userController.getMe);
router.patch("/me", userController.updateMe);
router.patch("/me/password", userController.changePassword);

export const userRoutes = router;
