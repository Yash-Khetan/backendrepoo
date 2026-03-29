import { db } from "../middlewares/dbconfig.js";
import { cases } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";
import { transformToML, callML, transformFromML } from "../services/mlService.js";
import { buildFraudGraph } from "../services/graphService.js";
import { buildRiskAttribution } from "../services/riskService.js";
import { logAudit } from "../services/auditService.js";

export const analyzeCase = async (req, res) => {
  const { id } = req.params;

  try {
    const targetCase = await db.query.cases.findFirst({
      where: eq(cases.id, id),
      with: { transactions: true },
    });

    if (!targetCase) {
      return res.status(404).json({ message: "Case not found" });
    }

    if (targetCase.status === "COMPLETED") {
      return res.status(400).json({ message: "Analysis already completed for this case" });
    }

    await db.update(cases)
      .set({ status: "ANALYZING" })
      .where(eq(cases.id, id));

    const mlPayload = transformToML({
      caseId: targetCase.id,
      displayId: targetCase.displayId,
      jurisdiction: targetCase.jurisdiction,
      customerDetails: targetCase.customerDetails,
      customerId: targetCase.customerId,
      pipelineStatus: targetCase.pipelineStatus,
      transactions: targetCase.transactions,
      rawPayload: targetCase,
    });

    const rawMlResponse = await callML({ path: "/analysis", payload: mlPayload, caseId: targetCase.id });
    const normalizedMl = transformFromML(rawMlResponse);

    const fraudGraph = buildFraudGraph(targetCase, normalizedMl);
    const riskAttribution = buildRiskAttribution(targetCase, fraudGraph);
    const finalStatus = riskAttribution.risk_score >= 0.6 ? "FLAGGED" : "DRAFT";

    const [updatedCase] = await db.update(cases)
      .set({
        status: finalStatus,
        riskScore: String(riskAttribution.risk_score),
        riskLevel: riskAttribution.risk_level,
        mlInsights: {
          raw: rawMlResponse,
          normalized: normalizedMl,
          graph: fraudGraph,
          riskAttribution,
        },
        pipelineStatus: {
          ingestion: "completed",
          enrichment: "completed",
          ml_analysis: "completed",
          narrative_gen: "pending",
        },
      })
      .where(eq(cases.id, id))
      .returning();

    await logAudit({
      caseId: id,
      action: "ML_ANALYSIS_COMPLETED",
      details: `Risk score ${riskAttribution.risk_score} calculated with typologies [${riskAttribution.typologies.join(", ")}].`,
      payload: { rawMlResponse, riskAttribution },
    });

    return res.status(200).json({
      message: "Analysis Completed",
      riskScore: updatedCase?.riskScore,
      status: updatedCase?.status,
    });
  } catch (error) {
    console.error("Analysis Error:", error.message);
    return res.status(500).json({ error: "Analysis pipeline failed", details: error.message });
  }
};
