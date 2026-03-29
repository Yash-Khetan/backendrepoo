# 🛡️ SAR-Guardian Backend 

A production-grade Compliance Orchestration Engine designed for high-stakes banking and AML (Anti-Money Laundering) workflows. This backend serves as the core intelligence layer, managing data ingestion, human-in-the-loop review processes, and integration with high-fidelity ML services.

---

## 🏗️ Architecture & Tech Stack

- **Runtime**: Node.js (Express.js Framework)
- **Database**: PostgreSQL (via [Neon.tech](https://neon.tech))
- **ORM**: [Drizzle ORM](https://orm.drizzle.team)
- **Security**: PBKDF2 Hashing, Secure Sessions, Rate Limiting, RBAC
- **Storage**: JSONB Document Storage for ML responses + Structured SQL Tables

---

## 🛠️ Folder Structure

```text
backend/
├── controllers/      # Route handlers and business logic
├── middlewares/      # RBAC, Authentication, Database configuration
├── routes/           # API Endpoint definitions
├── src/db/           # Drizzle schema definitions and migrations
├── utils/            # Helper functions
├── seed.js           # Database population script
└── index.js          # Main entry point
```

---

## 🔐 Security Framework

The backend implements "Defense in Depth" security standards:

- **RBAC (Role-Based Access Control)**: Strictly enforces Junior Analyst, Senior Analyst, and Admin permissions.
- **OWASP Session Management**: 
  - `httpOnly` and `sameSite: lax` cookies to prevent XSS and CSRF.
  - Automated session regeneration on login to prevent session fixation.
- **Rate Limiting**: Throttles requests (100 per 15 minutes per IP) to prevent DDoS and automated scraping.
- **Data Integrity**: Uses PostgreSQL's ACID properties via Drizzle for transactional consistency in audit logs.
- **Credential Safety**: PBKDF2 hashing with unique salts (1000 iterations).

---

## 🌐 API Reference

### 1. Authentication (`/api/auth`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/login` | Public | Manual session initialization & RBAC role retrieval. |
| `POST` | `/logout` | Authenticated | Full server-side session destruction. |
| `GET` | `/me` | Authenticated | Verification of active session and role. |

### 2. SAR Ingestion (`/api/ingest`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/csv` | Authenticated | Uploads raw transaction files (Multer) → Parsed → ML Engine → PostgreSQL. |

### 3. Generated Reports (`/api/generated-sars`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Senior/Junior | Retrieves all compliance reports (with high-fidelity JSONB payloads). |
| `GET` | `/:caseId` | Senior/Junior | Fetches the specific evidence and narrative for a single case. |

### 4. Mathematical Evidence (`/api/evidence`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/:caseId` | Case-Assigned | Fetches anomaly scores, mathematical traces, and regulatory violation mapping. |

---

## 🚀 Running Locally

### 1. Prerequisites
- Node.js (v18+)
- PostgreSQL (or Neon.tech connection string)

### 2. Installation
```bash
npm install
```

### 3. Environment Setup
Create a `.env` file:
```env
DATABASE_URL=your_postgres_connection_string
SESSION_SECRET=your_super_secret_key
PORT=5000
```

### 4. Database Sync & Seeding
```bash
# Push schema to DB
npx drizzle-kit push

# Seed with mock Junior/Senior data
npm run seed
```

### 5. Start Server
```bash
npm start
# or for development
npm run dev
```

---

## 📊 Database Schema Summary

| Table | High-Level Purpose |
| :--- | :--- |
| `users` | Role management (Analyst vs Admin). |
| `cases` | Lifecycle tracking (Ingested → In-Review → Filed). |
| `transactions` | Individual transaction metadata for evidence API. |
| `sars` | "Cold storage" of complex ML results (narratives, risk scores). |
| `audit_logs` | Regulatory compliance trail of all user actions. |

---

## 🤖 ML Integration Logic
The backend uses a **Robust Fallback Pattern**. If the external ML engine is offline, the backend automatically generates a "Matrix Fallback" SAR report based on the uploaded CSV data, ensuring the Compliance team never experiences downtime.
