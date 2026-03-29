import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";

dotenv.config();

import session from "express-session";

// Route imports
import authRoutes from "./routes/authRoutes.js";
import generatedSarRoutes from "./routes/generatedSarRoutes.js";
import evidenceRoutes from "./routes/evidenceRoutes.js";
import ingestionRoutes from "./routes/ingestionRoutes.js";

import rateLimit from "express-rate-limit"; // Security: Rate Limiting

const app = express();
const PORT = process.env.PORT || 5000;

// ─── Middleware ─────────────────────────────────────
app.set("trust proxy", 1); // Trust first proxy for secure cookies

app.use(cors({
    origin: [
        "http://localhost:5000",
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:3000",
        "http://127.0.0.1:8080",
    ],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
}));
app.use(express.json({ limit: "100mb" }));
app.use(helmet());

// ─── API Rate Limiting (Anti-Scraping / DDoS) ───────
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes window
    max: 100, // strictly limit each IP to 100 requests per window
    standardHeaders: true, // Send rate limit info in Ratelimit headers
    legacyHeaders: false, // Disable X-RateLimit
    message: { error: "Security Alert: Too many requests from this IP. To prevent unauthorized data scraping, please wait 15 minutes." }
});

// Apply rate limiting specifically to all /api endpoints
app.use("/api", apiLimiter);

// ─── Secure Session Management (OWASP Compliant) ────
app.use(session({
    name: "sar_session_id", // OWASP: change default connect.sid
    secret: process.env.SESSION_SECRET || "12345-SuperSecretFallback-67890",
    resave: false,
    saveUninitialized: false, // Don't create session until logged in
    cookie: {
        httpOnly: true, // Prevent XSS reading the cookie
        secure: process.env.NODE_ENV === "production", // HTTPS only in prod
        sameSite: "lax", // CSRF prevention
        maxAge: 1000 * 60 * 60 * 24 // 24 hours absolute timeout
    }
}));

// ─── Health / Status ────────────────────────────────
app.get("/", (req, res) =>
    res.json({ status: "online", message: "SAR Generator API is live!" })
);
app.get("/health", (req, res) =>
    res.status(200).json({ status: "OK", timestamp: new Date().toISOString() })
);

// ─── API Routes ─────────────────────────────────────
app.use("/api/auth", authRoutes);                // Auth & Sessions
app.use("/api/generated-sars", generatedSarRoutes); // ML webhook + Frontend Fetch
app.use("/api/evidence", evidenceRoutes);        // Secure Evidence Orchestration
app.use("/api/ingest", ingestionRoutes);         // CSV Upload → ML → DB Pipeline

// ─── Server Start ───────────────────────────────────
app.listen(PORT, () => {
    console.log(`🚀 Essential Server on http://localhost:${PORT}`);
    console.log(`   POST /api/auth/login    — RBAC Session Mgt`);
    console.log(`   GET  /api/generated-sars— Data stored for frontend`);
});
