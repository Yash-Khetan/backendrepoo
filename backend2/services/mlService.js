import axios from "axios";
import https from "https";
import { db } from "../middlewares/dbconfig.js";
import { auditLogs } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";

const ML_BASE_URL = process.env.ML_API_BASE_URL || "https://sar-generator.onrender.com";
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;

const agent = new https.Agent({
  rejectUnauthorized: false,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const writeAudit = async ({ caseId, action, actor = "ML_SERVICE", details, payload, response }) => {
  console.log(`[ML] ${action}${caseId ? ` for case ${caseId}` : ""} - ${details || ""}`);

  if (!caseId) return;

  try {
    await db.insert(auditLogs).values({
      caseId,
      action,
      actor,
      details: `${details || "ML adapter event"}`,
      payload: {
        request: payload || null,
        response: response || null,
      },
    });
  } catch (error) {
    console.error(`[ML] Failed to write audit log for case ${caseId}:`, error.message);
  }
};

const safeParseJSON = async (response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
};

export const transformToML = (input) => {
  const transactions = Array.isArray(input.transactions)
    ? input.transactions.map((transaction) => ({
        id: transaction.displayId || transaction.externalTxId || transaction.id,
        amount: Number(transaction.amount) || 0,
        currency: transaction.currency || "USD",
        timestamp: transaction.timestamp || transaction.date || new Date().toISOString(),
        category: transaction.category || null,
        isFlagged: Boolean(transaction.isFlagged),
        sender: {
          name: transaction.senderDetails?.name || transaction.senderDetails?.accountName || null,
          account: transaction.senderDetails?.account || transaction.senderDetails?.accountNumber || null,
          customerId: transaction.senderDetails?.customerId || null,
          location: transaction.senderDetails?.location || transaction.senderDetails?.country || null,
          raw: transaction.senderDetails || {},
        },
        receiver: {
          name: transaction.receiverDetails?.name || transaction.receiverDetails?.accountName || null,
          account: transaction.receiverDetails?.account || transaction.receiverDetails?.accountNumber || null,
          customerId: transaction.receiverDetails?.customerId || null,
          location: transaction.receiverDetails?.location || transaction.receiverDetails?.country || null,
          raw: transaction.receiverDetails || {},
        },
      }))
    : [];

  const mlPayload = {
    caseId: input.caseId,
    displayId: input.displayId,
    jurisdiction: input.jurisdiction,
    customer: input.customerDetails || null,
    customerId: input.customerId || null,
    pipelineStatus: input.pipelineStatus || {},
    transactions,
    metadata: {
      source: "backend-ingestion",
      timestamp: new Date().toISOString(),
      rawPayload: input.rawPayload || null,
    },
  };

  return mlPayload;
};

export const transformFromML = (output) => {
  if (!output || typeof output !== "object") {
    return { raw: output };
  }

  const normalized = {
    raw: output,
    risk_score: null,
    risk_level: null,
    typologies: [],
    clusters: [],
    graph_patterns: [],
    alerts: [],
    anomalies: [],
    evidence: [],
    ml_metadata: {},
  };

  const maybeNumber = (value) => {
    if (value === null || value === undefined) return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };

  const scoreKeys = ["risk_score", "riskScore", "score", "risk"];
  for (const key of scoreKeys) {
    if (output[key] != null) {
      normalized.risk_score = maybeNumber(output[key]);
      break;
    }
  }

  const levelKeys = ["risk_level", "riskLevel", "level", "severity"];
  for (const key of levelKeys) {
    if (output[key] != null) {
      normalized.risk_level = String(output[key]).toUpperCase();
      break;
    }
  }

  normalized.typologies = output.typologies || output.patterns || output.alerts?.map((a) => a.type || a.category).filter(Boolean) || [];
  normalized.clusters = output.clusters || output.network?.clusters || output.graph?.clusters || [];
  normalized.graph_patterns = output.graph_patterns || output.network?.patterns || output.graph?.patterns || [];
  normalized.alerts = output.alerts || output.anomalies || output.signals || [];
  normalized.anomalies = output.anomalies || output.alerts || [];
  normalized.evidence = output.evidence || output.supportingEvidence || [];
  normalized.ml_metadata = output.metadata || {};

  return normalized;
};

export const callML = async ({ path, payload, caseId }) => {
  const url = `${ML_BASE_URL.replace(/\/$/, "")}${path}`;
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
      await writeAudit({ caseId, action: "ML_REQUEST_STARTED", details: `Calling ${url} (attempt ${attempt})`, payload });

      const response = await axios.post(url, payload || {}, {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        httpsAgent: agent,
        timeout: DEFAULT_TIMEOUT_MS,
      });

      clearTimeout(timeout);

      const responseBody = response.data;
      await writeAudit({ caseId, action: "ML_RESPONSE_RECEIVED", details: `Status ${response.status}`, payload, response: responseBody });

      if (response.status < 200 || response.status >= 300) {
        const message = responseBody?.message || response.statusText || "ML service error";
        lastError = new Error(`[ML] ${response.status}: ${message}`);
        if (attempt < MAX_RETRIES) {
          await sleep(500 * attempt);
          continue;
        }
        throw lastError;
      }

      return responseBody;
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      console.warn(`[ML] Attempt ${attempt} failed for ${url}:`, error.message);
      if (attempt < MAX_RETRIES) {
        await sleep(500 * attempt);
        continue;
      }
      await writeAudit({ caseId, action: "ML_REQUEST_FAILED", details: error.message, payload });
      throw error;
    }
  }

  throw lastError;
};
