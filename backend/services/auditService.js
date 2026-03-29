import { db } from "../middlewares/dbconfig.js";
import { auditLogs } from "../src/db/schemas.ts";

export const logAudit = async ({ caseId, action, actor = "BACKEND", details, payload }) => {
  const logEntry = {
    caseId: caseId || null,
    action,
    actor,
    details: details || action,
    payload: payload || null,
  };

  console.log(`[AUDIT] ${actor} ${action}${caseId ? ` for case ${caseId}` : ""}: ${details || "no details"}`);

  try {
    if (caseId) {
      await db.insert(auditLogs).values(logEntry);
    }
  } catch (error) {
    console.error(`[AUDIT] Failed to persist audit log for case ${caseId}:`, error.message);
  }
};
