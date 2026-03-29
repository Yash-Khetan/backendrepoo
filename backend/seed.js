import { db } from "./middlewares/dbconfig.js";
import { cases, transactions, sars, customers } from "./src/db/schemas.js"; // or .ts if your setup requires it. We'll rely on tsx runtime.
import { sql } from "drizzle-orm";

const runSeed = async () => {
    console.log("🌱 Starting Database Seed Injection...");

    try {
        // --- 1. Seed 5 Mock Customers ---
        console.log("Injecting 5 Dummy Customers...");
        const customerData = Array.from({ length: 5 }).map((_, i) => ({
            displayId: `CUST-DEMO-00${i + 1}`,
            name: ["Yash Khetan", "Nishant Singh", "John Doe", "Jane Smith", "Global Cartel LLC"][i],
            riskRating: i === 4 ? "critical" : "high",
            kycStatus: "verified",
            country: ["IN", "UK", "US", "CH", "RU"][i]
        }));
        const insertedCustomers = await db.insert(customers).values(customerData).returning({ id: customers.id });

        // --- 2. Seed 5 Active Cases ---
        console.log("Injecting 5 active Cases...");
        const caseData = insertedCustomers.map((cust, i) => ({
            displayId: `SAR-${Math.floor(1000 + Math.random() * 9000)}`,
            status: i % 2 === 0 ? "IN_REVIEW" : "FLAGGED", // Mixed queue statuses for the React UI
            riskLevel: i === 4 ? "CRITICAL" : "HIGH",
            jurisdiction: "Global/Other",
            customerId: cust.id,
            pipelineStatus: { ingestion: "completed", enrichment: "completed", ml_analysis: "completed", narrative_gen: "completed" }
        }));
        const insertedCases = await db.insert(cases).values(caseData).returning({ id: cases.id });

        // --- 3. Seed 5 Transactions per Case (Making the Evidence API work!) ---
        console.log("Injecting Transactions to satisfy the CSV Evidence check...");
        const txData = [];
        insertedCases.forEach((c) => {
            for (let i = 0; i < 5; i++) {
                txData.push({
                    displayId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
                    caseId: c.id,
                    externalTxId: `EXT-${Date.now()}-${i}`,
                    amount: (Math.random() * 90000 + 10000).toFixed(2),
                    currency: "USD",
                    timestamp: new Date(),
                    senderDetails: { name: "Sender Corp", acc_id: "ACC-111" },
                    receiverDetails: { name: "Receiver Corp", acc_id: "ACC-222" },
                    isFlagged: i === 0 // Force at least one flag per case
                });
            }
        });
        await db.insert(transactions).values(txData);

        // --- 4. Seed 5 Completely Formatted ML SAR Responses ---
        console.log("Injecting 5 AI-Generated SAR JSON Payloads...");
        const sarsData = insertedCases.map((c, i) => ({
            caseId: c.id, 
            caseMetadata: {
                case_id: c.id,
                date_generated: new Date().toISOString().split("T")[0],
                reporting_unit: "AML Compliance",
                primary_country: "IN",
                ai_confidence: 0.98
            },
            subjectProfile: {
                account_id: `ACC-DEMO-${i}`,
                risk_score: 95 + i,
                risk_category: "HIGH",
                risk_types: ["Structuring", "Layering"]
            },
            transactionSummary: {
                total_amount: 450000.00,
                transaction_count: 5,
                suspicious_transaction_count: 1,
                patterns_detected: ["Rapid Movement"]
            },
            narrativeGeneration: {
                suspicious_activity_description: `Here is the official narrative. The subject was detected moving roughly $450,000 across multiple borders rapidly exactly matching FinCEN Typology patterns. The LLM confirms this is a severe alert.`,
                conclusion: `Case assessed as HIGH risk.`
            },
            hallucinationValidation: {
                passed: true,
                hallucination_risk: 0.1,
                checks: [{ check: "dollar_amounts", passed: true }]
            }
        }));
        await db.insert(sars).values(sarsData);

        console.log("✅ Seed complete! Your Dashboard + Evidence API will now have 5 perfect entries.");
        process.exit(0);

    } catch (error) {
        console.error("❌ Seeding Failed:", error);
        process.exit(1);
    }
};

runSeed();
