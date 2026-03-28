// import { db } from "../middlewares/dbconfig.js";
// import { cases, transactions as transactionsTable, auditLogs } from "../src/db/schemas.ts";
// import { sql, eq } from "drizzle-orm";
// import { transformToML, callML, transformFromML } from "../services/mlService.js";
// import { buildFraudGraph } from "../services/graphService.js";
// import { logAudit } from "../services/auditService.js";

// const normalizeHeader = (header) =>
//   header
//     .trim()
//     .replace(/\s+/g, "_")
//     .replace(/-+/g, "_")
//     .replace(/[^a-zA-Z0-9_]/g, "")
//     .replace(/_([a-z])/g, (_, c) => c.toUpperCase());

// const parseCsvValue = (key, value) => {
//   const trimmed = value?.trim?.();
//   if (trimmed === "" || trimmed == null) return null;
//   if (/^(true|false)$/i.test(trimmed)) return trimmed.toLowerCase() === "true";
//   if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
//   if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
//     try {
//       return JSON.parse(trimmed);
//     } catch (error) {
//       return trimmed;
//     }
//   }
//   return trimmed;
// };

// const parseCsv = (csvText) => {
//   const parseRow = (line) => {
//     const values = [];
//     let current = "";
//     let inQuotes = false;

//     for (let index = 0; index < line.length; index += 1) {
//       const char = line[index];
//       if (char === '"') {
//         inQuotes = !inQuotes;
//         continue;
//       }
//       if (char === "," && !inQuotes) {
//         values.push(current);
//         current = "";
//         continue;
//       }
//       current += char;
//     }

//     values.push(current);
//     return values;
//   };

//   const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
//   if (lines.length === 0) return [];

//   const headers = parseRow(lines[0]).map(normalizeHeader);
//   return lines.slice(1).map((line) => {
//     const values = parseRow(line);
//     const row = {};
//     headers.forEach((header, index) => {
//       row[header] = parseCsvValue(header, values[index] ?? "");
//     });
//     return row;
//   });
// };

// export const ingestData = async (req, res) => {
//   try {
//     let { transactions, customerMetadata } = req.body || {};

//     if (req.file) {
//       const csvText = req.file.buffer.toString("utf8");
//       transactions = parseCsv(csvText);
//     }

//     if (typeof transactions === "string") {
//       try {
//         transactions = JSON.parse(transactions);
//       } catch (error) {
//         // keep as string if parse fails and let validation catch it
//       }
//     }

//     if (typeof customerMetadata === "string") {
//       try {
//         customerMetadata = JSON.parse(customerMetadata);
//       } catch (error) {
//         // preserve raw string if parse fails
//       }
//     }

//     // Ensure CSV fields map properly to nested transaction schemas
//     if (transactions && Array.isArray(transactions) && req.file) {
//       transactions = transactions.map(t => {
//         // Case-insensitive key lookup helper for CSVs
//         const getVal = (possibleKeys) => {
//           const lowerKeyMap = Object.keys(t).reduce((acc, k) => { acc[k.toLowerCase().replace(/_/g, '')] = k; return acc; }, {});
//           for (const pk of possibleKeys) {
//             const actualKey = lowerKeyMap[pk.toLowerCase().replace(/_/g, '')];
//             if (actualKey !== undefined) return t[actualKey];
//           }
//           return null;
//         };

//         return {
//           ...t,
//           amount: getVal(['amount', 'txnamount']) || t.amount,
//           currency: getVal(['currency', 'txncurrency']) || t.currency || "USD",
//           timestamp: getVal(['timestamp', 'date', 'txndate']) || t.timestamp,
//           category: getVal(['category']) || t.category,
//           externalTxId: getVal(['externaltxid', 'txid', 'transactionid', 'id']) || t.externalTxId,
//           isFlagged: getVal(['isflagged', 'flagged']) || t.isFlagged || false,
//           senderDetails: t.senderDetails || {
//             name: getVal(['sendername', 'sender']),
//             acc_id: getVal(['senderaccount']),
//             country: getVal(['sendercountry', 'senderlocation']),
//           },
//           receiverDetails: t.receiverDetails || {
//             name: getVal(['receivername', 'receiver', 'beneficiaryname', 'beneficiary']),
//             acc_id: getVal(['receiveraccount', 'beneficiaryaccount']),
//             country: getVal(['receivercountry', 'receiverlocation', 'beneficiarycountry']),
//           }
//         };
//       });

//       // Extract customer metadata from the first transaction if not provided
//       if (!customerMetadata && transactions.length > 0) {
//         const firstTx = transactions[0];
//         customerMetadata = {
//           dbId: firstTx.senderDetails?.acc_id || `CUST-${Date.now()}`,
//           name: firstTx.senderDetails?.name || "Unknown",
//         };
//       }
//     }

//     console.log("Parsed Transactions Sample:", transactions?.[0]);

//     if (!transactions || !Array.isArray(transactions) || transactions.length === 0) {
//       return res.status(400).json({ message: "Invalid transaction array or empty file" });
//     }

//     const primaryCurrency = transactions[0]?.currency || "INR";
//     const jurisdictionMap = {
//       INR: "FIU-IND (India)",
//       USD: "FINCEN (USA)",
//       GBP: "UKFIU (UK)",
//       EUR: "AMLD (EU)",
//     };

//     const deadline = new Date();
//     deadline.setDate(deadline.getDate() + 30);

//     let newCase = null;
//     let caseRecord = null;
//     let caseId = null;
//     let displayId = null;

//     try {
//       const maxCaseResult = await db.execute(
//         sql`SELECT display_id FROM cases WHERE display_id LIKE 'SAR-%' ORDER BY display_id DESC LIMIT 1`
//       );
//       const maxCaseRow = maxCaseResult?.rows?.[0] || maxCaseResult?.[0];
//       const lastCaseNum = maxCaseRow?.displayId
//         ? parseInt(maxCaseRow.displayId.replace("SAR-", ""), 10)
//         : 0;
//       const newCaseDisplayId = `SAR-${String(lastCaseNum + 1).padStart(4, "0")}`;

//       const maxTxnResult = await db.execute(
//         sql`SELECT display_id FROM transactions WHERE display_id LIKE 'TXN-%' ORDER BY display_id DESC LIMIT 1`
//       );
//       const maxTxnRow = maxTxnResult?.rows?.[0] || maxTxnResult?.[0];
//       const lastTxnNum = maxTxnRow?.displayId
//         ? parseInt(maxTxnRow.displayId.replace("TXN-", ""), 10)
//         : 0;

//       newCase = await db.transaction(async (tx) => {
//         const [createdCase] = await tx.insert(cases).values({
//           displayId: newCaseDisplayId,
//           status: "INGESTED",
//           jurisdiction: jurisdictionMap[primaryCurrency] || "Global/Other",
//           deadlineDate: deadline,
//           customerDetails: customerMetadata || null,
//           customerId: customerMetadata?.dbId || null,
//           pipelineStatus: {
//             ingestion: "completed",
//             enrichment: "pending",
//             ml_analysis: "pending",
//             narrative_gen: "pending",
//           },
//         }).returning({ id: cases.id, displayId: cases.displayId });

//         const normalizedData = transactions.map((t, index) => ({
//           displayId: `TXN-${String(lastTxnNum + index + 1).padStart(6, "0")}`,
//           caseId: createdCase.id,
//           amount: t.amount.toString(),
//           senderDetails: t.senderDetails || {},
//           receiverDetails: t.receiverDetails || {},
//           timestamp: new Date(t.timestamp || Date.now()),
//           externalTxId: t.externalTxId || t.external_tx_id || null,
//           currency: t.currency || "INR",
//           category: t.category || null,
//           isFlagged: t.isFlagged || false,
//         }));

//         await tx.insert(transactionsTable).values(normalizedData);

//         await tx.insert(auditLogs).values({
//           caseId: createdCase.id,
//           action: "CASE_INGESTED",
//           actor: "SYSTEM",
//           details: `Case ${newCaseDisplayId} ingested with ${transactions.length} transactions from ${jurisdictionMap[primaryCurrency] || "Global"} region.`,
//         });

//         return createdCase;
//       });

//       caseRecord = await db.query.cases.findFirst({
//         where: eq(cases.id, newCase.id),
//         with: { transactions: true },
//       });

//       caseId = newCase.id;
//       displayId = newCase.displayId;
//     } catch (dbError) {
//       console.warn("DB unavailable, using fallback case_id");
//       console.error("Ingestion Error:", dbError.message);
//       caseId = `CASE-${Date.now()}`;
//       displayId = caseId;
//     }

//     let mlPayload;
//     const sourceCase = caseRecord || {
//       id: caseId,
//       displayId: displayId || caseId,
//       jurisdiction: jurisdictionMap[primaryCurrency] || "Global/Other",
//       customerDetails: customerMetadata || null,
//       customerId: customerMetadata?.dbId || null,
//       pipelineStatus: {
//         ingestion: "completed",
//         enrichment: "pending",
//         ml_analysis: "pending",
//         narrative_gen: "pending",
//       },
//       transactions,
//     };

//     mlPayload = transformToML({
//       caseId: sourceCase.id,
//       displayId: sourceCase.displayId,
//       jurisdiction: sourceCase.jurisdiction,
//       customerDetails: sourceCase.customerDetails,
//       customerId: sourceCase.customerId,
//       pipelineStatus: sourceCase.pipelineStatus,
//       transactions: sourceCase.transactions,
//       rawPayload: req.body,
//     });

//     try {
//       const rawMlResponse = await callML({ path: "/analysis", payload: mlPayload, caseId: sourceCase.id });
//       const transformedMl = transformFromML(rawMlResponse);
//       const fraudGraph = buildFraudGraph(sourceCase, transformedMl);

//       if (caseRecord) {
//         try {
//           await db.update(cases).set({
//             mlInsights: {
//               rawPayload: req.body,
//               mlRequest: mlPayload,
//               mlResponse: transformedMl,
//               fraudGraph,
//             },
//             pipelineStatus: {
//               ingestion: "completed",
//               enrichment: "completed",
//               ml_analysis: "completed",
//               narrative_gen: "pending",
//             },
//           }).where(eq(cases.id, caseRecord.id));

//           await logAudit({
//             caseId: caseRecord.id,
//             action: "ML_ANALYSIS_STORED",
//             details: "ML response stored after ingestion.",
//             payload: { mlRequest: mlPayload, mlResponse: transformedMl },
//           });
//         } catch (dbError) {
//           console.warn("DB unavailable during ML persistence, skipping save");
//           console.error("Ingestion Error:", dbError.message);
//         }
//       }
//     } catch (mlError) {
//       console.error("ML integration failed during ingestion:", mlError.message);
//       if (caseRecord) {
//         try {
//           await db.update(cases).set({
//             pipelineStatus: {
//               ingestion: "completed",
//               enrichment: "completed",
//               ml_analysis: "failed",
//               narrative_gen: "pending",
//             },
//             mlInsights: {
//               rawPayload: req.body,
//               mlRequest: mlPayload,
//               mlResponse: { error: mlError.message },
//             },
//           }).where(eq(cases.id, caseRecord.id));

//           await logAudit({
//             caseId: caseRecord.id,
//             action: "ML_ANALYSIS_FAILED",
//             details: mlError.message,
//           });
//         } catch (dbError) {
//           console.warn("DB unavailable during ML failure logging, skipping log");
//           console.error("Ingestion Error:", dbError.message);
//         }
//       }
//     }

//     return res.status(201).json({
//       case_id: caseId,
//       status: "success",
//     });
//   } catch (error) {
//     console.error("Ingestion Error:", error.message);
//     return res.status(500).json({ error: "Failed to ingest data" });
//   }
// };
