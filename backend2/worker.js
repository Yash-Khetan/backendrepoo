// import { Worker } from 'bullmq';
// import { redisConnection } from './middlewares/redis.js';
// import { db } from './middlewares/dbconfig.js';
// import { cases, auditLogs } from './src/db/schemas.ts';
// import { eq } from 'drizzle-orm';
// import { getIO } from './utils/socket.js';
// import { callML, transformFromML } from './services/mlService.js';

// const worker = new Worker('narrative-generation', async (job) => {
//   const { caseId } = job.data;
//   console.log(`[WORKER] Starting Narrative for Case: ${caseId}`);

//   try {
//     const targetCase = await db.query.cases.findFirst({
//       where: eq(cases.id, caseId),
//       with: { transactions: true, evidence: true },
//     });

//     if (!targetCase) {
//       throw new Error(`Case ${caseId} not found`);
//     }

//     const promptContext = {
//       caseId: targetCase.id,
//       jurisdiction: targetCase.jurisdiction,
//       customer: targetCase.customerDetails,
//       transactions: targetCase.transactions,
//       evidence: targetCase.evidence,
//       guidelines: "Use formal regulatory tone. Focus on suspicious patterns and explainable risk drivers.",
//       metadata: {
//         pipelineStatus: targetCase.pipelineStatus,
//       },
//     };

//     const rawResponse = await callML({ path: "/generate-sar", payload: promptContext, caseId });
//     const normalized = transformFromML(rawResponse);

//     const narrative =
//       typeof normalized.raw === 'string'
//         ? normalized.raw
//         : normalized.raw?.narrative || normalized.raw?.summary || normalized.raw?.text || JSON.stringify(normalized.raw);

//     await db.transaction(async (tx) => {
//       await tx.update(cases)
//         .set({
//           summaryLlm: narrative,
//           status: 'IN_REVIEW',
//           updatedAt: new Date(),
//           mlInsights: {
//             ...(targetCase.mlInsights || {}),
//             narrative: normalized,
//           },
//         })
//         .where(eq(cases.id, caseId));

//       await tx.insert(auditLogs).values({
//         caseId,
//         action: 'NARRATIVE_GENERATED',
//         actor: 'SYSTEM_WORKER',
//         details: 'Automated SAR narrative generated using the ML orchestration layer.',
//         payload: { mlResponse: normalized },
//       });
//     });

//     getIO().to(caseId).emit('narrative_ready', {
//       caseId,
//       status: 'COMPLETED',
//       narrative,
//     });

//     console.log(`[WORKER] Successfully generated narrative for ${caseId}`);
//     return { success: true };
//   } catch (error) {
//     console.error(`[WORKER ERROR] Job ${job.id}:`, error);
//     throw error;
//   }
// }, { connection: redisConnection });
