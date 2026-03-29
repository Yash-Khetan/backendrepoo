import axios from "axios";
import { db } from "../middlewares/dbconfig.js";
import { cases } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";

export const getEvidenceForCSV = async (req, res) => {
    const { caseId } = req.params;

    try {
        // 1. HARD GATE: Verify that a CSV has actually been uploaded and parsed into the Database
        const targetCase = await db.query.cases.findFirst({
            where: eq(cases.id, caseId),
            with: { transactions: true } // Pull transactions to verify CSV data exists
        });

        if (!targetCase || !targetCase.transactions || targetCase.transactions.length === 0) {
            // Block execution if no CSV was uploaded for this flow
            return res.status(403).json({ 
                error: "Evidence extraction blocked.", 
                message: "No CSV file has been uploaded for this case yet. Please upload transaction data first." 
            });
        }

        // 2. Fetch Evidence from the ML API
        const mlEvidenceUrl = "https://sar-generator.onrender.com/api/v1/evidence";
        
        let mlResponseData;
        try {
            const response = await axios.get(mlEvidenceUrl, {
                // Pass the caseId so the ML gives evidence strictly corresponding to the uploaded CSV
                params: { case_id: targetCase.displayId || caseId }
            });
            mlResponseData = response.data;
        } catch (mlError) {
            console.error("Failed to fetch ML evidence:", mlError.message);
            return res.status(502).json({ error: "External ML Evidence Service offline or failed." });
        }

        // 3. Return the specific CSV-matched evidence back to the frontend
        return res.status(200).json({
            message: "Evidence retrieved successfully",
            caseId: caseId,
            evidence: mlResponseData
        });

    } catch (error) {
        console.error("Critical Evidence Flow Error:", error);
        return res.status(500).json({ error: "Internal Server Error reading evidence." });
    }
};
