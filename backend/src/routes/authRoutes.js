import express from 'express';
import {
    loginUser,
    logoutUser,
    getCurrentUser,
    changePasswordController,
    forgotPasswordRequest,
    adminResetPassword
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { loginRateLimiter } from '../middleware/rateLimiter.js';
import { validateLoginInput } from '../middleware/validatorMiddleware.js';
import { doubleCsrfProtection, ensureCsrfSession, generateCsrfToken } from '../middleware/csrfMiddleware.js';

const router = express.Router();

// Public route to obtain / refresh CSRF token
router.get('/csrf-token', ensureCsrfSession, (req, res) => {
    const csrfToken = generateCsrfToken(req, res);
    return res.json({ success: true, data: { csrfToken } });
});

router.use(ensureCsrfSession, doubleCsrfProtection);

// System Admin sign-in
router.post('/login', loginRateLimiter(), validateLoginInput, loginUser);

// Public self-service forgot password (rate-limited — same limiter as login)
// Timing-safe: always returns 200 regardless of whether the user exists
router.post('/forgot-password', loginRateLimiter(), forgotPasswordRequest);

// Protected session invalidation / logout route
router.post('/logout', protect, logoutUser);

// Protected user profile route
router.get('/me', protect, getCurrentUser);

// Protected change password route (for first-time login and regular updates)
router.post('/change-password', protect, changePasswordController);

// Protected admin reset-password route (Admin, Sports President, Coordinator-scoped)
router.post('/admin-reset-password', protect, adminResetPassword);

export default router;
