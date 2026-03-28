// Auth Middleware for Session-Based Access Control

// 1. Check if user is logged in
export const isAuthenticated = (req, res, next) => {
    if (req.session && req.session.user) {
        return next();
    }
    return res.status(401).json({ error: "Unauthorized: Please log in first." });
};

// 2. Check if user has specific roles
export const requireRole = (allowedRoles) => {
    return (req, res, next) => {
        // Ensure user is verified first
        if (!req.session || !req.session.user) {
            return res.status(401).json({ error: "Unauthorized: Please log in first." });
        }

        const userRole = req.session.user.role;
        
        if (allowedRoles.includes(userRole)) {
            return next();
        }

        // OWASP: Always return a generic 403 Forbidden for insufficient permissions
        return res.status(403).json({ error: "Forbidden: You do not have the required permissions." });
    };
};
