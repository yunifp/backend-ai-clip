import { Router } from "express";
import { settingController } from "../controllers/setting.controller";
import { verifyToken } from "../middleware/auth.middleware";
import { isAdmin } from "../middleware/role.middleware";

const router = Router();

// Semua route di sini wajib Login dan wajib Admin
router.use(verifyToken);
router.use(isAdmin);

router.get("/", settingController.getAllSettings);
router.put("/:key", settingController.updateSetting);

export default router;
