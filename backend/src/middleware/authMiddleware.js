import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/securityConfig.js';
import pool from '../config/db.js';

export const canUseSportsPortal = (user) =>
    user?.role === 'Admin' && (user.admin_scope == null || user.admin_scope === 'Full');

export const protect = async (req, res, next) => {
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies?.token) {
        token = req.cookies.token;
    }

    if (!token) {
        return res.status(401).json({ 
            success: false,
            error: { code: 'NO_TOKEN', message: 'Not authorized: No session token provided.' } 
        });
    }

    try {
        // 1. Cryptographically verify token signature
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });

        // 2. Query current token_version, active status, and admin_scope from database
        const [rows] = await pool.execute(
            'SELECT token_version, is_active, admin_scope, role, must_change_password, username FROM users WHERE id = ? LIMIT 1',
            [decoded.id]
        );
        const user = rows[0];

        if (!canUseSportsPortal(user) || !user.is_active) {
            return res.status(401).json({
                success: false,
                error: { code: 'UNAUTHORIZED', message: 'User account not found or disabled.' }
            });
        }

        // 3. Verify token_version matches
        if (decoded.token_version === undefined || decoded.token_version !== user.token_version) {
            return res.status(401).json({
                success: false,
                error: { code: 'SESSION_EXPIRED', message: 'Session expired, please log in again.' }
            });
        }

        const passwordRoutes = ['/api/auth/me', '/api/auth/change-password', '/api/auth/logout'];
        if (user.must_change_password && !passwordRoutes.includes(req.originalUrl.split('?')[0])) {
            return res.status(403).json({ success: false, error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Change your password before continuing.' } });
        }

        // 4. Set user context and resolve department if Coordinator/Student
        req.user = {
            ...decoded,
            role: user.role,
            username: user.username,
            name: decoded.name || user.username,
            admin_scope: user.admin_scope || decoded.admin_scope || 'Full'
        };
        req.token = token;

        if (req.user.role === 'Coordinator' ) {
            const [deptRows] = await pool.execute(
                'SELECT id, code, name FROM departments WHERE coordinator_user_id = ? LIMIT 1',
                [req.user.id]
            );
            if (deptRows[0]) {
                req.user.dept_id = deptRows[0].id;
                req.user.deptCode = deptRows[0].code;
                req.user.dept = deptRows[0].code;
            }
        }

        return next();
    } catch (error) {
        console.warn('[AuthMiddleware] Token Verification Failed:', error.message);
        return res.status(401).json({ 
            success: false,
            error: { code: 'INVALID_TOKEN', message: 'Not authorized: Invalid or expired session token.' } 
        });
    }
};

export const optionalProtect = async (req, res, next) => {
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies?.token) {
        token = req.cookies.token;
    }

    if (!token) {
        return next();
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const [rows] = await pool.execute(
            'SELECT token_version, is_active, admin_scope, role, must_change_password, username FROM users WHERE id = ? LIMIT 1',
            [decoded.id]
        );
        const user = rows[0];

        if (canUseSportsPortal(user) && user.is_active && !user.must_change_password && decoded.token_version !== undefined && decoded.token_version === user.token_version) {
            req.user = {
                ...decoded,
            role: user.role,
            username: user.username,
            name: decoded.name || user.username,
                admin_scope: user.admin_scope || decoded.admin_scope || 'Full'
            };
            req.token = token;

            if (req.user.role === 'Coordinator' ) {
                const [deptRows] = await pool.execute(
                    'SELECT id, code, name FROM departments WHERE coordinator_user_id = ? LIMIT 1',
                    [req.user.id]
                );
                if (deptRows[0]) {
                    req.user.dept_id = deptRows[0].id;
                    req.user.deptCode = deptRows[0].code;
                    req.user.dept = deptRows[0].code;
                }
            }
        }
    } catch {
        // Optional auth: ignore token errors and continue as unauthenticated
    }
    return next();
};


export const authorize = (...roles) => {
    const roleAliases = {
        'Admin': ['Admin', 'Director of Physical Education', 'Sys-Admin', 'Sys Admin'],
        'Director of Physical Education': ['Admin', 'Director of Physical Education', 'Sys-Admin', 'Sys Admin'],
        'President': ['President', 'Sports President'],
        'Sports President': ['President', 'Sports President'],
        'Coordinator': ['Coordinator', 'Department Sports Coordinator', 'Department Coordinator'],
        'Department Sports Coordinator': ['Coordinator', 'Department Sports Coordinator', 'Department Coordinator'],
        'Team Captain': ['Team Captain', 'Captain'],
        'Score Updater': ['Score Updater', 'Umpire'],
        'Student': ['Student', 'Student Athlete', 'Player'],
        'Player': ['Student', 'Student Athlete', 'Player']
    };

    return (req, res, next) => {
        if (!req.user) {
            return res.status(403).json({ 
                success: false,
                error: { code: 'FORBIDDEN', message: 'Not authorized: User unauthenticated.' }
            });
        }

        const userRole = req.user.role;
        const isAuthorized = roles.some(role => {
            if (role === userRole) return true;
            const aliases = roleAliases[role];
            return aliases && aliases.includes(userRole);
        });

        if (!isAuthorized) {
            return res.status(403).json({ 
                success: false,
                error: { 
                    code: 'FORBIDDEN', 
                    message: `User role '${userRole || 'unauthenticated'}' is not authorized to access this resource.` 
                }
            });
        }
        next();
    };
};

export const requireAdminScope = (requiredScope) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(403).json({
                success: false,
                error: { code: 'FORBIDDEN', message: 'Authentication required.' }
            });
        }

        // If user is not Admin (e.g. Sports President), bypass admin_scope check
        if (req.user.role !== 'Admin') {
            return next();
        }

        const userScope = req.user.admin_scope || 'Full';
        if (userScope === 'Full' || userScope === requiredScope) {
            return next();
        }

        return res.status(403).json({
            success: false,
            error: {
                code: 'FORBIDDEN_SCOPE',
                message: `Admin scope '${userScope}' is not authorized to access this resource.`
            }
        });
    };
};

