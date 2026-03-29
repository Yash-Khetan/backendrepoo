import { db } from "../middlewares/dbconfig.js";
import { cases, auditLogs } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";
import { getIO } from '../utils/socket.js';
import { callML, transformFromML } from '../services/mlService.js';
import { logAudit } from '../services/auditService.js';

export const generateNarrative = async (req, res) => {
    const { id } = req.params;

    try {
        // 1. Fetch the Complete Grounding Context
        const targetCase = await db.query.cases.findFirst({
            where: eq(cases.id, id),
            with: {
                transactions: true,
                evidence: true
            }
        });

        // 2. THE HARD GATE: Human Review Check
        if (!targetCase.complianceChecklist?.evidence_attached) {
            return res.status(403).json({
                message: "Narrative blocked: Analyst must approve evidence first."
            });
        }

        const promptContext = {
            caseId: targetCase.id,
            jurisdiction: targetCase.jurisdiction,
            customer: targetCase.customerDetails,
            transactions: targetCase.transactions,
            evidence: targetCase.evidence,
            guidelines: "Use formal regulatory tone. Focus on suspicious patterns and explainable risk drivers.",
            metadata: {
                pipelineStatus: targetCase.pipelineStatus,
            },
        };

        // 3. GENERATE NARRATIVE SYNCHRONOUSLY
        const rawResponse = await callML({ path: "/generate-sar", payload: promptContext, caseId: id });
        const normalized = transformFromML(rawResponse);
        
        const narrative =
            typeof normalized.raw === 'string'
                ? normalized.raw
                : normalized.raw?.narrative || normalized.raw?.summary || normalized.raw?.text || JSON.stringify(normalized.raw);

        // 4. SAVE & AUDIT
        await db.transaction(async (tx) => {
            await tx.update(cases)
                .set({
                    summaryLlm: narrative,
                    status: "IN_REVIEW",
                    updatedAt: new Date(),
                    mlInsights: {
                        ...(targetCase.mlInsights || {}),
                        narrative: normalized,
                    },
                })
                .where(eq(cases.id, id));

            await tx.insert(auditLogs).values({
                caseId: id,
                action: "NARRATIVE_GENERATED",
                actor: "SYSTEM",
                details: "Automated SAR narrative generated synchronously through ML orchestration layer.",
                payload: { mlResponse: normalized }
            });
        });
        
        // Broadcast over WebSockets
        getIO().to(id).emit('narrative_ready', {
            caseId: id,
            status: 'COMPLETED',
            narrative,
        });

        return res.status(200).json({
            message: "Narrative generated successfully",
            narrative
        });
    } catch (error) {
        console.error(`Narrative generation failed for case ${id}:`, error.message);
        return res.status(500).json({ error: error.message });
    }
};