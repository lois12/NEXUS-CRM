import { Router } from 'express';
import { login, logout, register, getMe } from '../controllers/authController';
import { authenticateToken, requireRole } from '../middleware/auth';
import { rateLimitAuth } from '../middleware/rateLimit';

const router = Router();

router.post('/login', rateLimitAuth, login);
router.post('/logout', authenticateToken, logout);
router.post('/register', authenticateToken, requireRole('super_admin', 'руководитель'), register);
router.get('/me', authenticateToken, getMe);

export default router;
