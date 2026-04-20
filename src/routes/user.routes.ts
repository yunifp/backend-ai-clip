import { Router } from "express";
import { userController } from "../controllers/user.controller";
import { verifyToken } from "../middleware/auth.middleware";
import { uploadProfile } from "../middleware/upload.middleware";

const router = Router();

// Semua route di bawah ini wajib menggunakan Token JWT
router.use(verifyToken);

router.post("/change-password", userController.changePassword);
router.post("/change-email/request", userController.requestEmailChange);
router.post("/change-email/verify", userController.verifyEmailChange);
router.put(
  "/avatar",
  uploadProfile.single("avatar"),
  userController.updateAvatar,
);

export default router;
