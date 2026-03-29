export const buildAnalytics = (caseData = {}, graph = {}, mlInsights = {}) => {
  const transactions = Array.isArray(caseData.transactions) ? caseData.transactions : [];
  const totalAmount = transactions.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const txnCount = transactions.length;

  const byDay = transactions.reduce((acc, tx) => {
    const day = new Date(tx.timestamp || tx.date || Date.now()).toISOString().slice(0, 10);
    acc[day] = (acc[day] || 0) + 1;
    return acc;
  }, {});

  const averageAmount = txnCount > 0 ? totalAmount / txnCount : 0;
  const flaggedTransactions = transactions.filter((tx) => tx.isFlagged).length;

  const clusterSummary = Array.isArray(graph.clusters)
    ? graph.clusters.map((cluster, index) => ({ clusterId: `CLUSTER-${index + 1}`, nodeCount: cluster.length }))
    : [];

  const anomalySummary = {
    confirmed: Array.isArray(mlInsights.alerts) ? mlInsights.alerts.length : 0,
    typologies: Array.isArray(mlInsights.typologies) ? mlInsights.typologies : [],
    clusters: Array.isArray(mlInsights.clusters) ? mlInsights.clusters : [],
  };

  return {
    volume: {
      totalAmount,
      transactionCount: txnCount,
      averageAmount,
      flaggedTransactions,
    },
    frequency: byDay,
    clusterSummary,
    anomalySummary,
    graphMetrics: {
      nodeCount: graph.nodes?.length || 0,
      edgeCount: graph.edges?.length || 0,
    },
    riskOverview: {
      riskScore: mlInsights.risk_score || null,
      riskLevel: mlInsights.risk_level || null,
      topTypologies: mlInsights.typologies || [],
    },
  };
};
