import { Router } from "express";
import { serviceController } from "../controllers/service.controller";
import { verifyToken } from "../middleware/auth.middleware";
import { isAdmin } from "../middleware/role.middleware";

const router = Router();

router.use(verifyToken);
router.get("/detail/:code", serviceController.getServiceDetail);

router.use(isAdmin);

// Endpoint CRUD Service
router.post("/", serviceController.createService); // Create
router.get("/", serviceController.getAllServices); // Read All
router.get("/:id", serviceController.getServiceById); // Read One
router.put("/:id", serviceController.updateService); // Update
router.delete("/:id", serviceController.deleteService); // Delete
export default router;
