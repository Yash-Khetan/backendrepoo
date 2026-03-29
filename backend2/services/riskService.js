export const detectRuleRiskSignals = (transactions = []) => {
  const normalizedTransactions = Array.isArray(transactions)
    ? transactions.map((tx) => ({
        amount: Number(tx.amount) || 0,
        sender: tx.senderDetails || {},
        receiver: tx.receiverDetails || {},
        timestamp: new Date(tx.timestamp || tx.date || Date.now()),
        isFlagged: Boolean(tx.isFlagged),
      }))
    : [];

  const smurfing = normalizedTransactions.filter((tx) => tx.amount > 0 && tx.amount < 10000).length >= 4;

  const crossBorder = normalizedTransactions.some((tx) => {
    const senderCountry = String(tx.sender.country || tx.sender.location || "").toLowerCase();
    const receiverCountry = String(tx.receiver.country || tx.receiver.location || "").toLowerCase();
    return senderCountry && receiverCountry && senderCountry !== receiverCountry;
  });

  const transactionGraph = new Map();
  normalizedTransactions.forEach((tx) => {
    const from = tx.sender.account || tx.sender.accountNumber || tx.sender.name;
    const to = tx.receiver.account || tx.receiver.accountNumber || tx.receiver.name;
    if (!from || !to) return;
    if (!transactionGraph.has(from)) transactionGraph.set(from, new Set());
    transactionGraph.get(from).add(to);
  });

  let circular = false;
  const visited = new Set();
  const stack = new Set();

  const dfs = (node) => {
    if (stack.has(node)) {
      circular = true;
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);
    stack.add(node);
    const neighbors = transactionGraph.get(node) || new Set();
    neighbors.forEach((neighbor) => dfs(neighbor));
    stack.delete(node);
  };

  transactionGraph.forEach((_, node) => {
    if (!visited.has(node)) {
      dfs(node);
    }
  });

  const rapidMovement = normalizedTransactions.some((tx) => {
    return tx.amount > 100000 && tx.isFlagged;
  }) || normalizedTransactions.length > 10 && normalizedTransactions.some((tx) => tx.isFlagged);

  return {
    smurfing,
    rapid_movement: rapidMovement,
    circular_transactions: circular,
    cross_border: crossBorder,
  };
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const buildRiskAttribution = (caseData, graph = {}) => {
  const mlInsights = caseData.mlInsights || {};
  const mlRiskScore = Number(mlInsights.risk_score ?? mlInsights.riskScore ?? 0) || 0;
  const mlTypologies = Array.isArray(mlInsights.typologies) ? mlInsights.typologies : [];

  const ruleSignals = detectRuleRiskSignals(caseData.transactions || []);
  const ruleTypologies = [];

  if (ruleSignals.smurfing) ruleTypologies.push("smurfing");
  if (ruleSignals.cross_border) ruleTypologies.push("cross-border");
  if (ruleSignals.circular_transactions) ruleTypologies.push("circular_transactions");
  if (ruleSignals.rapid_movement) ruleTypologies.push("rapid_movement");

  const typologies = Array.from(new Set([...mlTypologies, ...ruleTypologies]));
  const ruleCount = ruleTypologies.length;
  const combinedScore = clamp(mlRiskScore + ruleCount * 0.08, 0, 1);

  const flaggedChains = [];
  if (Array.isArray(graph.flagged_paths) && graph.flagged_paths.length > 0) {
    graph.flagged_paths.forEach((chain) => {
      flaggedChains.push({
        path: chain.path || [],
        reason: chain.reason || "Graph-based suspicious path",
      });
    });
  }

  if (ruleSignals.circular_transactions && flaggedChains.length === 0) {
    flaggedChains.push({
      path: ["circular"],
      reason: "Rule-based loop detected in transaction graph",
    });
  }

  return {
    risk_score: combinedScore,
    risk_level: combinedScore >= 0.85 ? "CRITICAL" : combinedScore >= 0.6 ? "HIGH" : combinedScore >= 0.35 ? "MEDIUM" : "LOW",
    typologies,
    ruleSignals,
    flagged_chains: flaggedChains,
  };
};
