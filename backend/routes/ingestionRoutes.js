import express from "express";
import { upload, ingestCSV } from "../controllers/IngestionController.js";

const router = express.Router();

// POST /api/ingest/csv — Multer handles the file, then the controller processes it
router.post("/csv", upload.single("file"), ingestCSV);

export default router;
