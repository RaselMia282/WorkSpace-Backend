import { Router } from "express";
import { authController } from "./auth.controller";

const router = Router();
router.post("/registration", authController.pendingRegisterUser);
router.post("/verify-email", authController.verifyEmailAndCreateUser);
router.post("/login", authController.loginUser);
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);
router.post("/logout", authController.logout);
router.post("/me", authController.getMyProfile);
router.post("/google-login", authController.googleLogin);

export const authRoutes = router;
