import express from "express";
import { getRiskAttribution } from "../controllers/RiskController.js";
import { getEvidenceByCase } from "../controllers/EvidenceController.js";
import { getAnalyticsByCase } from "../controllers/AnalyticsController.js";
import { getGlobalRisks } from "../controllers/GlobalRiskController.js";

const router = express.Router();

router.get("/risk/:id", getRiskAttribution);
router.get("/evidence/:id", getEvidenceByCase);
router.get("/analytics/:id", getAnalyticsByCase);
router.get("/global-risks", getGlobalRisks);

export default router;
