import { db } from "./middlewares/dbconfig.js";
import { cases, transactions, sars, customers, users } from "./src/db/schemas.ts";
import crypto from "crypto";
import { sql } from "drizzle-orm";

// Helper to securely generate password hashes (matching authController)
const generatePasswordHash = (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
    return { salt, hash };
};

const runSeed = async () => {
    console.log("🌱 Starting Database Seed Injection...");

    try {
        // --- 0. Clear Existing Data (Optional but recommended for a clean demo) ---
        console.log("Cleaning old data...");
        await db.delete(sars);
        await db.delete(transactions);
        await db.delete(cases);
        await db.delete(customers);
        await db.delete(users);

        // --- 1. Seed Users (RBAC setup) ---
        console.log("Injecting RBAC Users...");
        const existingUsers = await db.query.users.findFirst();
        if (!existingUsers) {
            const jrAuth = generatePasswordHash("SecurePass123!");
            const srAuth = generatePasswordHash("SecurePass123!");
            const adminAuth = generatePasswordHash("AdminPass123!");

            await db.insert(users).values([
                { username: "jr_analyst", role: "JR_ANALYST", salt: jrAuth.salt, passwordHash: jrAuth.hash },
                { username: "sr_analyst", role: "SR_ANALYST", salt: srAuth.salt, passwordHash: srAuth.hash },
                { username: "admin", role: "ADMIN", salt: adminAuth.salt, passwordHash: adminAuth.hash }
            ]);
            console.log("✅ Users seeded.");
        } else {
            console.log("⏩ Users already exist, skipping.");
        }

        // --- 2. Seed 5 Mock Customers ---
        console.log("Injecting 5 Dummy Customers...");
        const customerData = [
            { displayId: "CUST-DEMO-001", name: "Yash Khetan", riskRating: "low", kycStatus: "verified", country: "IN" },
            { displayId: "CUST-DEMO-002", name: "Nishant Singh", riskRating: "medium", kycStatus: "verified", country: "UK" },
            { displayId: "CUST-DEMO-003", name: "John Doe", riskRating: "high", kycStatus: "verified", country: "US" },
            { displayId: "CUST-DEMO-004", name: "Jane Smith", riskRating: "high", kycStatus: "verified", country: "CH" },
            { displayId: "CUST-DEMO-005", name: "Global Cartel LLC", riskRating: "critical", kycStatus: "pending", country: "RU" }
        ];
        const insertedCustomers = await db.insert(customers).values(customerData).returning({ id: customers.id });

        // --- 3. Seed 5 Active Cases ---
        console.log("Injecting 5 Active Cases...");
        const caseData = insertedCustomers.map((cust, i) => ({
            displayId: `SAR-100${i + 1}`,
            status: i % 2 === 0 ? "IN_REVIEW" : "FLAGGED",
            riskLevel: i === 4 ? "CRITICAL" : i > 2 ? "HIGH" : "MEDIUM",
            riskScore: (80 + i * 4).toFixed(2),
            jurisdiction: "Global/Other",
            customerId: cust.id,
            pipelineStatus: { ingestion: "completed", enrichment: "completed", ml_analysis: "completed", narrative_gen: "completed" },
            complianceChecklist: {
                identity_verified: true,
                linked_tx_verified: true,
                narrative_confirmed: i % 2 === 0,
                evidence_attached: true
            }
        }));
        const insertedCases = await db.insert(cases).values(caseData).returning({ id: cases.id });

        // --- 4. Seed Transactions per Case ---
        console.log("Injecting Transactions for evidence verification...");
        const txData = [];
        insertedCases.forEach((c, caseIndex) => {
            for (let i = 0; i < 5; i++) {
                txData.push({
                    displayId: `TXN-${caseIndex}${i}0001`,
                    caseId: c.id,
                    externalTxId: `EXT-${Date.now()}-${caseIndex}-${i}`,
                    amount: (Math.random() * 90000 + 10000).toFixed(2),
                    currency: "USD",
                    timestamp: new Date(),
                    senderDetails: { name: "Sender Corp", acc_id: "ACC-SRC-111" },
                    receiverDetails: { name: "Receiver Corp", acc_id: "ACC-REC-222" },
                    isFlagged: i === 0 
                });
            }
        });
        await db.insert(transactions).values(txData);

        // --- 5. Seed ML SAR Reports ---
        console.log("Injecting 5 AI-Generated SAR JSON Payloads...");
        const sarsData = insertedCases.map((c, i) => ({
            caseId: `SAR-100${i + 1}`, // linking via display ID logic for easier lookup
            caseMetadata: {
                case_id: `SAR-100${i + 1}`,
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
                suspicious_activity_description: `Official Narrative: The system detected multiple suspicious transactions totaling $450,000 for Case SAR-100${i + 1}. Patterns match Layering and Structuring typologies.`,
                conclusion: `Case assessed as HIGH risk. Recommended for immediate filing.`
            },
            hallucinationValidation: {
                passed: true,
                hallucination_risk: 0.05,
                checks: [{ check: "dollar_amounts", passed: true }, { check: "account_ids", passed: true }]
            }
        }));
        await db.insert(sars).values(sarsData);

        console.log("✅ Seed complete! Your Dashboard, RBAC, and Evidence API are now fully functional.");
        process.exit(0);

    } catch (error) {
        console.error("❌ Seeding Failed:", error);
        process.exit(1);
    }
};

runSeed();
