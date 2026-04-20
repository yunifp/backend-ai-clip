import { Router } from "express";
import {
  generateClipperAction,
  downloadClipAction,
  getMyProcessedVideos,
  getClipsBySourceId

} from "../controllers/clipper.controller";
import { verifyToken } from "../middleware/auth.middleware";

const router = Router();
router.use(verifyToken);

// Endpoint Inti
router.post("/generate", generateClipperAction);
router.post("/download", downloadClipAction);
router.get('/my-videos', getMyProcessedVideos);
router.get('/clips/:sourceId', getClipsBySourceId);

export default router;
