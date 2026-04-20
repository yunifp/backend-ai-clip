import { Router } from "express";
import { authController } from "../controllers/auth.controller";

const router = Router();

// Auth Flow
router.post("/register", authController.register);
router.post("/verify-register", authController.verifyRegisterOtp);
router.post("/login", authController.login);

// Google Flow
router.post("/google", authController.googleAuth);
router.post("/google/complete", authController.googleCompleteRegistration);

// Password Recovery
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);

export default router;
