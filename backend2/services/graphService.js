export const buildFraudGraph = (caseData, mlInsights = {}) => {
  const nodeMap = new Map();
  const edges = [];
  const accountPairs = new Map();

  const normalizeEntityId = (value, prefix) => {
    if (!value) return null;
    return `${prefix}:${String(value).trim()}`;
  };

  const addNode = (id, type, label, metadata = {}) => {
    if (!id) return null;
    if (!nodeMap.has(id)) {
      nodeMap.set(id, { id, type, label: label || id, metadata });
    }
    return nodeMap.get(id);
  };

  const addEdge = (source, target, relation, metadata = {}) => {
    if (!source || !target || source === target) return;
    edges.push({ source, target, relation, metadata });
  };

  const addAccountNode = (party, direction) => {
    const accountId = normalizeEntityId(party?.account || party?.accountNumber || party?.id, "acct");
    if (!accountId) return null;
    return addNode(
      accountId,
      "account",
      party?.name || party?.account || `Account ${accountId}`,
      {
        owner: party?.name,
        customerId: party?.customerId,
        location: party?.location || party?.country,
        direction,
        raw: party,
      }
    );
  };

  const addLocationNode = (party) => {
    const location = party?.location || party?.country || party?.city;
    if (!location) return null;
    const locationId = normalizeEntityId(location, "loc");
    return addNode(locationId, "location", location, { raw: party });
  };

  const addCustomerNode = (customer) => {
    if (!customer || !customer.name) return null;
    const customerId = normalizeEntityId(customer.id || customer.displayId || customer.name, "cust");
    return addNode(customerId, "customer", customer.name, { raw: customer });
  };

  const transactions = Array.isArray(caseData.transactions) ? caseData.transactions : [];

  const customerNode = addCustomerNode(caseData.customerDetails || caseData.customer);

  transactions.forEach((transaction) => {
    const txnId = normalizeEntityId(transaction.displayId || transaction.externalTxId || transaction.id, "txn");
    if (!txnId) return;

    addNode(txnId, "transaction", `Txn ${transaction.displayId || transaction.externalTxId || transaction.id}`, {
      amount: Number(transaction.amount) || 0,
      timestamp: transaction.timestamp || transaction.date,
      category: transaction.category,
      isFlagged: Boolean(transaction.isFlagged),
      raw: transaction,
    });

    const sender = addAccountNode(transaction.senderDetails, "outgoing");
    const receiver = addAccountNode(transaction.receiverDetails, "incoming");
    const senderLocation = addLocationNode(transaction.senderDetails);
    const receiverLocation = addLocationNode(transaction.receiverDetails);

    if (sender && receiver) {
      addEdge(sender.id, txnId, "transfer_out", { amount: Number(transaction.amount) || 0 });
      addEdge(txnId, receiver.id, "transfer_in", { amount: Number(transaction.amount) || 0 });

      if (customerNode && (customerNode.metadata.raw?.id === transaction.senderDetails?.customerId || customerNode.metadata.raw?.id === transaction.receiverDetails?.customerId)) {
        addEdge(customerNode.id, txnId, "subject_of", {});
      }

      const accountPairKey = `${sender.id}::${receiver.id}`;
      accountPairs.set(accountPairKey, (accountPairs.get(accountPairKey) || 0) + 1);
    }

    if (senderLocation && sender) {
      addEdge(sender.id, senderLocation.id, "located_in", {});
    }
    if (receiverLocation && receiver) {
      addEdge(receiver.id, receiverLocation.id, "located_in", {});
    }
  });

  accountPairs.forEach((count, pairKey) => {
    if (count > 1) {
      const [source, target] = pairKey.split("::");
      addEdge(source, target, "frequent_transfer", { count });
    }
  });

  const nodes = Array.from(nodeMap.values());

  const adjacency = new Map();
  edges.forEach(({ source, target }) => {
    if (!adjacency.has(source)) adjacency.set(source, new Set());
    if (!adjacency.has(target)) adjacency.set(target, new Set());
    adjacency.get(source).add(target);
    adjacency.get(target).add(source);
  });

  const visited = new Set();
  const clusters = [];

  const traverse = (startId) => {
    const queue = [startId];
    const cluster = [];
    visited.add(startId);

    while (queue.length) {
      const nodeId = queue.shift();
      cluster.push(nodeId);
      (adjacency.get(nodeId) || []).forEach((neighbor) => {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      });
    }

    return cluster;
  };

  nodes.forEach((node) => {
    if (!visited.has(node.id)) {
      clusters.push(traverse(node.id));
    }
  });

  const flagged_paths = [];
  const mlPatterns = Array.isArray(mlInsights?.graph_patterns) ? mlInsights.graph_patterns : [];

  mlPatterns.forEach((pattern, index) => {
    if (!Array.isArray(pattern.nodes) || pattern.nodes.length === 0) return;
    flagged_paths.push({
      path: pattern.nodes,
      reason: pattern.pattern_type ? `ML pattern: ${pattern.pattern_type}` : `ML graph pattern #${index + 1}`,
    });
  });

  if (flagged_paths.length === 0) {
    const cycleEdge = edges.find((edge) => edge.source === edge.target);
    if (cycleEdge) {
      flagged_paths.push({
        path: [cycleEdge.source, cycleEdge.target],
        reason: "Detected circular transaction path in the graph.",
      });
    }
  }

  return {
    nodes,
    edges,
    clusters,
    flagged_paths,
    metadata: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
    },
  };
};
