import { db } from "../middlewares/dbconfig.js";
import { cases } from "../src/db/schemas.ts";

export const getGlobalRisks = async (req, res) => {
  try {
    const allCases = await db.query.cases.findMany({
      columns: [cases.id, cases.displayId, cases.status, cases.mlInsights],
    });

    const typologyCounts = {};
    const clusterCounts = {};
    const crossCasePatterns = {};

    allCases.forEach((item) => {
      const mlInsights = item.mlInsights || {};
      const typologies = Array.isArray(mlInsights.typologies) ? mlInsights.typologies : [];
      typologies.forEach((typology) => {
        typologyCounts[typology] = (typologyCounts[typology] || 0) + 1;
      });

      const clusters = Array.isArray(mlInsights.clusters) ? mlInsights.clusters : [];
      clusters.forEach((cluster) => {
        const clusterKey = typeof cluster === "string" ? cluster : JSON.stringify(cluster);
        clusterCounts[clusterKey] = (clusterCounts[clusterKey] || 0) + 1;
      });

      const alerts = Array.isArray(mlInsights.alerts) ? mlInsights.alerts : [];
      alerts.forEach((alert) => {
        const label = alert.type || alert.category || alert.description || "unknown";
        crossCasePatterns[label] = (crossCasePatterns[label] || 0) + 1;
      });
    });

    const topTypologies = Object.entries(typologyCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }));

    const highRiskClusters = Object.entries(clusterCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([cluster, count]) => ({ cluster, count }));

    const topPatterns = Object.entries(crossCasePatterns)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([pattern, count]) => ({ pattern, count }));

    return res.status(200).json({
      topTypologies,
      highRiskClusters,
      crossCasePatterns: topPatterns,
      caseCount: allCases.length,
    });
  } catch (error) {
    console.error("Global risk aggregation failed:", error.message);
    return res.status(500).json({ error: "Failed to aggregate global risk data", details: error.message });
  }
};
