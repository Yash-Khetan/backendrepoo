import crypto from "crypto";
import { db } from "../middlewares/dbconfig.js";
import { users } from "../src/db/schemas.ts";
import { eq } from "drizzle-orm";

// Helper to securely generate password hashes
const generatePasswordHash = (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
    return { salt, hash };
};

const verifyPassword = (password, salt, storedHash) => {
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
    return hash === storedHash;
};

// DEV ONLY: Seed users automatically if none exist to make testing easy
const ensureUsersExist = async () => {
    const existingUsers = await db.query.users.findFirst();
    if (!existingUsers) {
        console.log("No users found. Seeding database with Junior & Senior Analysts...");

        const jrAuth = generatePasswordHash("SecurePass123!");
        const srAuth = generatePasswordHash("SecurePass123!");

        await db.insert(users).values([
            { username: "jr_analyst", role: "JR_ANALYST", salt: jrAuth.salt, passwordHash: jrAuth.hash },
            { username: "sr_analyst", role: "SR_ANALYST", salt: srAuth.salt, passwordHash: srAuth.hash }
        ]);
        console.log("Seed complete.");
    }
};

// POST /api/auth/login
export const login = async (req, res) => {
    try {
        await ensureUsersExist(); // Lazy seed for proof of concept

        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: "Username and password required" });
        }

        // Fetch user completely from the database
        const userRecord = await db.query.users.findFirst({
            where: eq(users.username, username)
        });

        // OWASP Rule: Keep rejection messages generic to prevent user-enumeration
        if (!userRecord || !verifyPassword(password, userRecord.salt, userRecord.passwordHash)) {
            return res.status(401).json({ error: "Invalid credentials" });
        }

        // OWASP Rule: Implement Session Fixation protection by regenerating session upon login
        req.session.regenerate((err) => {
            if (err) return res.status(500).json({ error: "Session creation failed" });

            // Store secure session data natively from DB
            req.session.user = {
                id: userRecord.id,
                username: userRecord.username,
                role: userRecord.role
            };

            // Save session before responding
            req.session.save((err) => {
                if (err) return res.status(500).json({ error: "Session save failed" });
                
                return res.status(200).json({
                    message: "Login successful",
                    user: req.session.user
                });
            });
        });

    } catch (error) {
        console.error("Login failed:", error);
        return res.status(500).json({ error: "Internal login error" });
    }
};

// POST /api/auth/logout
export const logout = (req, res) => {
    // OWASP Rule: Destroy session completely server-side
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: "Logout failed" });
        
        // Clear the cookie client-side
        res.clearCookie("sar_session_id");
        return res.status(200).json({ message: "Logout successful" });
    });
};

// GET /api/auth/me
export const getSession = (req, res) => {
    if (req.session && req.session.user) {
        return res.status(200).json({ user: req.session.user });
    }
    return res.status(401).json({ error: "No active session" });
};
