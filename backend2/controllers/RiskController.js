import { db } from "../middlewares/dbconfig.js";
import { cases } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";
import { transformToML, callML, transformFromML } from "../services/mlService.js";
import { buildFraudGraph } from "../services/graphService.js";
import { buildRiskAttribution } from "../services/riskService.js";

export const getRiskAttribution = async (req, res) => {
  const { id } = req.params;

  try {
    const targetCase = await db.query.cases.findFirst({
      where: eq(cases.id, id),
      with: { transactions: true },
    });

    if (!targetCase) {
      return res.status(404).json({ message: "Case not found" });
    }

    let normalizedMl = targetCase.mlInsights?.normalized;
    let rawMlResponse = targetCase.mlInsights?.raw;

    if (!normalizedMl) {
      try {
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

        rawMlResponse = await callML({ path: "/analysis", payload: mlPayload, caseId: targetCase.id });
        normalizedMl = transformFromML(rawMlResponse);

        await db.update(cases).set({
          mlInsights: {
            ...targetCase.mlInsights,
            raw: rawMlResponse,
            normalized: normalizedMl,
          },
        }).where(eq(cases.id, targetCase.id));
      } catch (mlError) {
        console.warn("ML failed, using fallback");
      }
    }

    const fraudGraph = buildFraudGraph(targetCase, normalizedMl || targetCase.mlInsights || {});
    const attribution = buildRiskAttribution(targetCase, fraudGraph);

    return res.status(200).json({
      caseId: id,
      risk_score: attribution.risk_score,
      risk_level: attribution.risk_level,
      typologies: attribution.typologies,
      anomalies: normalizedMl?.alerts || attribution.ruleSignals || [],
      flagged_chains: attribution.flagged_chains,
      ruleSignals: attribution.ruleSignals,
      graph: {
        nodes: fraudGraph.nodes,
        edges: fraudGraph.edges,
        clusters: fraudGraph.clusters,
      },
    });
  } catch (error) {
    console.error("Risk attribution failed:", error.message);
    return res.status(500).json({ error: "Failed to calculate risk attribution", details: error.message });
  }
};
