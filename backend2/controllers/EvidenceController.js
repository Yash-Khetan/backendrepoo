import { db } from "../middlewares/dbconfig.js";
import { cases, evidence, auditLogs } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";
import { transformToML, callML, transformFromML } from "../services/mlService.js";
import { buildFraudGraph } from "../services/graphService.js";
import { compileEvidence } from "../services/evidenceService.js";
import { buildRiskAttribution } from "../services/riskService.js";
import { logAudit } from "../services/auditService.js";

const hydrateML = async (targetCase) => {
  if (targetCase.mlInsights?.normalized) {
    return targetCase.mlInsights.normalized;
  }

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

    const rawMlResponse = await callML({ path: "/analysis", payload: mlPayload, caseId: targetCase.id });
    const normalizedMl = transformFromML(rawMlResponse);

    try {
      await db.update(cases).set({
        mlInsights: {
          ...targetCase.mlInsights,
          raw: rawMlResponse,
          normalized: normalizedMl,
        },
      }).where(eq(cases.id, targetCase.id));
    } catch (persistError) {
      console.warn("DB unavailable when persisting ML insights for evidence");
      console.error("Evidence ML persistence error:", persistError.message);
    }

    return normalizedMl;
  } catch (mlError) {
    console.warn("ML failed, using fallback");
    return null;
  }
};

export const extractEvidence = async (req, res) => {
  const { id } = req.params;

  try {
    const targetCase = await db.query.cases.findFirst({
      where: eq(cases.id, id),
      with: { transactions: true },
    });

    if (!targetCase) {
      return res.status(404).json({ message: "Case not found" });
    }

    const normalizedMl = await hydrateML(targetCase);
    const fraudGraph = buildFraudGraph(targetCase, normalizedMl || targetCase.mlInsights || {});
    const riskAttribution = buildRiskAttribution(targetCase, fraudGraph);
    const compiled = compileEvidence(targetCase, fraudGraph, riskAttribution);

    await db.transaction(async (tx) => {
      if (compiled.suspiciousTransactions.length > 0) {
        await tx.insert(evidence).values({
          caseId: id,
          evidenceType: "SUSPICIOUS_TRANSACTIONS",
          description: `Identified ${compiled.suspiciousTransactions.length} suspicious transactions`,
          linkedTxIds: compiled.suspiciousTransactions.map((tx) => tx.id),
        });
      }

      await tx.insert(evidence).values({
        caseId: id,
        evidenceType: "LINKED_ENTITIES",
        description: `Captured ${compiled.linkedEntities.length} suspicious or related entities`,
        linkedTxIds: []
      });

      await tx.update(cases)
        .set({ status: "DRAFT", updatedAt: new Date() })
        .where(eq(cases.id, id));

      await tx.insert(auditLogs).values({
        caseId: id,
        action: "EVIDENCE_GENERATED",
        actor: "SYSTEM",
        details: `Evidence extracted with ${compiled.suspiciousTransactions.length} suspicious transactions and ${compiled.linkedEntities.length} linked entities.`,
      });
    });

    return res.status(200).json({
      message: "Evidence extracted successfully",
      evidence: compiled,
    });
  } catch (error) {
    console.error("Evidence extraction failed:", error.message);
    return res.status(500).json({ error: error.message });
  }
};

export const getEvidenceByCase = async (req, res) => {
  const { id } = req.params;

  try {
    const targetCase = await db.query.cases.findFirst({
      where: eq(cases.id, id),
      with: { transactions: true },
    });

    if (!targetCase) {
      return res.status(404).json({ message: "Case not found" });
    }

    const normalizedMl = await hydrateML(targetCase);
    const fraudGraph = buildFraudGraph(targetCase, normalizedMl || targetCase.mlInsights || {});
    const riskAttribution = buildRiskAttribution(targetCase, fraudGraph);
    const compiled = compileEvidence(targetCase, fraudGraph, riskAttribution);

    return res.status(200).json({
      caseId: id,
      evidence: compiled,
    });
  } catch (error) {
    console.error("Evidence retrieval failed:", error.message);
    return res.status(500).json({ error: "Failed to compile evidence", details: error.message });
  }
};
