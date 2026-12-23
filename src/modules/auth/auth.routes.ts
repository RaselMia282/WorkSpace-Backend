import { Router } from "express";
import { authController } from "./auth.controller";
import { auth } from "./auth.middlewate";

const router = Router();
router.post("/registration", authController.pendingRegisterUser);
router.post("/verify-email", authController.verifyEmailAndCreateUser);
router.post("/login", authController.loginUser);
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);
router.post("/logout", authController.logout);
router.post("/refresh-token", authController.refreshToken);
router.get("/me", auth(), authController.getMyProfile);
router.post("/me", auth(), authController.getMyProfile);
router.post("/google-login", authController.googleLogin);

export const authRoutes = router;
