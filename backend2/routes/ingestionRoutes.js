// import express from "express";
// import multer from "multer";
// import { ingestData } from "../controllers/IngestionController.js";

// const router = express.Router();
// const upload = multer({ storage: multer.memoryStorage() });

// const uploadCsv = (req, res, next) => {
//   upload.single("file")(req, res, (err) => {
//     if (err) return next(err);
//     if (req.file) return next();
//     upload.single("csv")(req, res, next);
//   });
// };

// // Layer 1: Data Ingestion Gatekeeper
// router.post("/", uploadCsv, ingestData);

// export default router;