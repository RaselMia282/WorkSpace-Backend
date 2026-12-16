import { Router } from "express";
import { authController } from "./auth.controller";

const router = Router();
router.post("/registration", authController.pendingRegisterUser);

export const authRoutes = router;
