export const compileEvidence = (caseData = {}, graph = {}, riskAttribution = {}) => {
  const transactions = Array.isArray(caseData.transactions) ? caseData.transactions : [];
  const mlInsights = caseData.mlInsights || {};

  const suspiciousTransactions = transactions
    .filter((tx) => tx.isFlagged || Number(tx.amount) >= 5000 || (mlInsights.alerts || []).some((alert) => {
      const txId = tx.externalTxId || tx.displayId || tx.id;
      return String(alert.transactionId || alert.txId || alert.reference).includes(txId);
    }))
    .map((tx) => ({
      id: tx.displayId || tx.externalTxId || tx.id,
      amount: Number(tx.amount) || 0,
      sender: tx.senderDetails,
      receiver: tx.receiverDetails,
      timestamp: tx.timestamp,
      category: tx.category,
      reason: tx.isFlagged ? "Marked by ingestion" : "High amount or ML alert",
    }));

  const linkedEntities = Array.isArray(graph.nodes)
    ? graph.nodes
        .filter((node) => ["account", "customer", "location"].includes(node.type))
        .map((node) => ({
          id: node.id,
          type: node.type,
          label: node.label,
          metadata: node.metadata,
        }))
    : [];

  const anomalySummaries = [];
  if (Array.isArray(mlInsights.alerts) && mlInsights.alerts.length > 0) {
    anomalySummaries.push(...mlInsights.alerts.map((alert) => ({
      title: alert.type || alert.description || "ML anomaly",
      description: alert.explanation || alert.detail || JSON.stringify(alert),
    })));
  }

  if (Array.isArray(riskAttribution.typologies) && riskAttribution.typologies.length > 0) {
    anomalySummaries.push({
      title: "Rule-based typologies",
      description: `Detected typologies: ${riskAttribution.typologies.join(", ")}`,
    });
  }

  const rootSummary = {
    suspiciousTransactionCount: suspiciousTransactions.length,
    linkedEntityCount: linkedEntities.length,
    riskScore: riskAttribution.risk_score || mlInsights.risk_score || null,
    topTypologies: riskAttribution.typologies || mlInsights.typologies || [],
  };

  return {
    suspiciousTransactions,
    linkedEntities,
    anomalySummaries,
    graphSummary: graph,
    summary: rootSummary,
  };
};
