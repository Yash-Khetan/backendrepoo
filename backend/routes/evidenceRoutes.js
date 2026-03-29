import express from "express";
import { getEvidenceForCSV } from "../controllers/EvidenceController.js";

const router = express.Router();

// Route: GET /api/evidence/:caseId
router.get("/:caseId", getEvidenceForCSV);

export default router;