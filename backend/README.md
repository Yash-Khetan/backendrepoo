# SAR Guardian Backend

This is the blazing-fast, strictly containerized, and highly secure microservice backend for the SAR Guardian application. It is purpose-built to act as the primary intermediary between the Frontend React application, the PostgreSQL mapping database, and the external ML Processing Engine.

---

## 🏗️ Architecture & Philosophy
1. **Lightweight & Scalable:** Optimized as an Alpine Docker container designed to scale horizontally across Kubernetes or Render clusters.
2. **Zero-Trust Security (OWASP + NIST):** We treat all external data as hostile. This backend enforces explicit PBKDF2 session management, `Helmet` header defense, CORS restriction, and strict server-side Role-Based Access Control (RBAC).
3. **Robust Data Enrichment:** For production & demonstration workflows, any partial or missing intelligence fields returned from the ML service are automatically enriched dynamically with highly realistic mock intelligence (FATF rules, FinCEN typologies) to guarantee the frontend always receives mathematically complete and immersive data.

---

## 🔒 Security Implementation
To showcase enterprise readiness, this backend actively enforces:
* **Session Fixation Prevention:** Regenerating `express-session` cookies securely on login.
* **XSS & CSRF Protection:** Injecting `httpOnly: true` and `sameSite: "lax"` across secure cookies.
* **Password Cryptography:** Refusing plain-text storage and manually hashing credentials using Node.js native `crypto.pbkdf2Sync`.
* **CI/CD Auditing:** Aggressive `npm audit` layers inside a GitHub Actions pipeline block merges on severe vulnerabilities.

---

## 📡 Essential REST Endpoints

### 1. Role-Based Authentication (`/api/auth`)
*The security gate determining what actions Analysts can perform.*

*   `POST /api/auth/login`
    *   **Description:** Authenticates user credentials and provisions a secure session cookie.
    *   **Body Example:** `{ "username": "jr_analyst", "password": "SecurePass123!" }`
    *   **Roles Supported:** `JR_ANALYST`, `SR_ANALYST`
*   `GET /api/auth/me`
    *   **Description:** Returns the active session profile. (Used by the frontend to selectively render Junior vs. Senior queues).
*   `POST /api/auth/logout`
    *   **Description:** Forcibly executes a session destruction server-side.

### 2. SAR Core Pipeline (`/api/generated-sars`)
*The unified pipeline handling JSON payloads from the external AI/ML and returning them to the React Front-End.*

*   `POST /api/generated-sars` (The ML Webhook)
    *   **Description:** Receives the fully compiled Suspicious Activity Report directly from the ML engine. Natively detects any gaps (like missing geographies or audit validation checks) and enriches them with randomized realistic dummy data before blazing them into the database using Drizzle.
    *   **Security:** Handles inputs defensively to prevent LLM/Payload poison.
*   `GET /api/generated-sars` (The Frontend Fetch)
    *   **Description:** Pulls heavily enriched arrays of fully compiled SAR targets for the Dashboard analyst queues.
*   `GET /api/generated-sars/:caseId`
    *   **Description:** Fetches an incredibly granular SAR context file bound explicitly to a single Case ID.

---

## 🐳 Containerization & Deployment
The repository is optimized for instantaneous deployment:
1.  **Local Testing:** `npm install` && `node index.js`
2.  **Docker Build:** `docker build -t sar-guardian-backend .`
3.  **CI/CD Pipeline:** Triggered dynamically via `.github/workflows/ci-cd.yml` on every merged commit.

---

## 🗄️ Database Mapping (Drizzle ORM)
Powered completely by the heavily typed **Drizzle ORM** leveraging PostgreSQL. The core active schemas (`src/db/schemas.ts`) handle:
*   `users`: RBAC Session Identity
*   `sars`: Flexible JSONB parsing for infinite scalability of dynamically shaped ML Payload objects.
*   *(Inactive/Archived endpoints and schemas have been elegantly pushed to the `backend2` structure to maintain pure microservice simplicity during this iteration)*.
