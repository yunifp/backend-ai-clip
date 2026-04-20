import { Router } from 'express';
import { getSuperadminStats } from '../../controllers/admin/admin.controller';
// Pastikan middleware auth sudah dibuat
import { verifyToken } from "../../middleware/auth.middleware";
import { isAdmin } from "../../middleware/role.middleware";

const router = Router();

router.use(verifyToken);
router.use(isAdmin);

router.get('/dashboard-stats', getSuperadminStats);

export default router;