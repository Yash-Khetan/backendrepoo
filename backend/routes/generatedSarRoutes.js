import express from "express";
import { saveGeneratedSar, getGeneratedSars, getGeneratedSarByCaseId } from "../controllers/GeneratedSarController.js";

const router = express.Router();

// ML Service sends data here
router.post("/", saveGeneratedSar);

// Frontend fetches generated SARs from here
router.get("/", getGeneratedSars);
router.get("/:caseId", getGeneratedSarByCaseId);

export default router;
