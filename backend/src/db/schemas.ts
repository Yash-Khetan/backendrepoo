import { pgTable, text, timestamp, decimal, jsonb, pgEnum, uuid, boolean } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Enums
export const caseStatusEnum = pgEnum("case_status", [
    "INGESTED",
    "ANALYZING",
    "FLAGGED",
    "DRAFT",
    "IN_REVIEW",
    "IN_QUEUE",
    "APPROVED",
    "FILED",
    "FAILED"
]);

export const riskLevelEnum = pgEnum("risk_level", [
    "LOW", "MEDIUM", "HIGH", "CRITICAL"
]);

export const userRoleEnum = pgEnum("user_role", [
    "JR_ANALYST", "SR_ANALYST", "ADMIN"
]);

// Users Table (RBAC)
export const users = pgTable("users", {
    id: uuid("id").primaryKey().defaultRandom(),
    username: text("username").unique().notNull(),
    passwordHash: text("password_hash").notNull(),
    salt: text("salt").notNull(),
    role: userRoleEnum("role").default("JR_ANALYST").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Case Table
export const cases = pgTable("cases", {
    id: uuid("id").primaryKey().defaultRandom(),
    status: caseStatusEnum("status").default("INGESTED").notNull(),
    displayId: text("display_id").unique(),  // "SAR-0001" for frontend display
    riskScore: decimal("risk_score", { precision: 5, scale: 2 }),
    riskLevel: riskLevelEnum("risk_level").default("LOW"),
    mlInsights: jsonb("ml_insights"),

    // REASON: Storing customer info directly in the case for rapid development
    customerDetails: jsonb("customer_details"),
    customerId: uuid("customer_id").references(() => customers.id),


    // --- REGULATORY FIELDS ---
    jurisdiction: text("jurisdiction"),
    violatedLaws: text("violated_laws").array(),
    deadlineDate: timestamp("deadline_date"),

    pipelineStatus: jsonb("pipeline_status").default({
        ingestion: "completed",
        enrichment: "pending",
        ml_analysis: "pending",
        narrative_gen: "pending"
    }),

    complianceChecklist: jsonb("compliance_checklist").default({
        identity_verified: false,
        linked_tx_verified: false,
        narrative_confirmed: false,
        evidence_attached: false
    }),

    summaryLlm: text("summary_llm"),
    assignedTo: text("assigned_to"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Transaction Table
export const transactions = pgTable("transactions", {
    id: uuid("id").primaryKey().defaultRandom(),
    displayId: text("display_id").unique(),  // "TXN-000001"
    caseId: uuid("case_id").references(() => cases.id, { onDelete: 'cascade' }).notNull(),
    externalTxId: text("external_tx_id"),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    currency: text("currency").default("INR").notNull(),
    timestamp: timestamp("timestamp").notNull(),
    senderDetails: jsonb("sender_details").notNull(),
    receiverDetails: jsonb("receiver_details").notNull(),
    category: text("category"),
    isFlagged: boolean("is_flagged").default(false).notNull(),
});

// Evidence Table
export const evidence = pgTable("evidence", {
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: uuid("case_id").references(() => cases.id, { onDelete: 'cascade' }).notNull(),
    evidenceType: text("evidence_type").notNull(),
    description: text("description").notNull(),
    linkedTxIds: text("linked_tx_ids").array(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

// AuditLog Table
export const auditLogs = pgTable("audit_logs", {
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: uuid("case_id").references(() => cases.id).notNull(),
    action: text("action").notNull(),
    actor: text("actor").notNull(),
    payload: jsonb("payload"),
    // REASON: Essential for human-readable audit trails (Layer 7)
    details: text("details"),
    timestamp: timestamp("timestamp").defaultNow().notNull(),
});


// Customer Table
export const customers = pgTable("customers", {
    id: uuid("id").primaryKey().defaultRandom(),
    displayId: text("display_id").unique(),               // "CUST-0001"
    name: text("name").notNull(),
    accounts: text("accounts").array().default([]),
    riskRating: text("risk_rating").default("low"),        // "high" | "medium" | "low"
    kycStatus: text("kyc_status").default("pending"),      // "verified" | "pending" | "expired"
    businessType: text("business_type"),
    country: text("country"),
    flagCount: decimal("flag_count", { precision: 10, scale: 0 }).default("0"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
});


// RELATIONS
// Change existing casesRelations to:
export const casesRelations = relations(cases, ({ one, many }) => ({
    customer: one(customers, {
        fields: [cases.customerId],
        references: [customers.id],
    }),
    transactions: many(transactions),
    evidence: many(evidence),
    auditLogs: many(auditLogs),
}));


// 2. You also need the Inverse Relations (One-to-One back to Case)
// This tells Drizzle how to "find" the case from an evidence ID
export const evidenceRelations = relations(evidence, ({ one }) => ({
    case: one(cases, {
        fields: [evidence.caseId],
        references: [cases.id],
    }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
    case: one(cases, {
        fields: [transactions.caseId],
        references: [cases.id],
    }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
    case: one(cases, {
        fields: [auditLogs.caseId],
        references: [cases.id],
    }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
    cases: many(cases),
}));

// SARs Table (From ML Engine)
export const sars = pgTable("sars", {
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: text("case_id"), // from case_metadata.case_id
    caseMetadata: jsonb("case_metadata"),
    subjectProfile: jsonb("subject_profile"),
    transactionSummary: jsonb("transaction_summary"),
    suspiciousTransactions: jsonb("suspicious_transactions").default([]),
    regulatoryMapping: jsonb("regulatory_mapping").default([]),
    riskIndicators: jsonb("risk_indicators").default([]),
    evidenceSummary: jsonb("evidence_summary"),
    narrativeGeneration: jsonb("narrative_generation"),
    debugContext: jsonb("debug_context"),
    hallucinationValidation: jsonb("hallucination_validation"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});
