import { Router } from 'express';
import { authenticateToken, requireRole } from '../middleware/auth';
import { asyncAuthHandler } from '../middleware/errorHandler';
import {
  getActiveSessions,
  getUserDossier,
  revokeSessionById,
  revokeAllUserSessions,
  revokeAllOtherSessions,
  cleanupOldSessions,
} from '../controllers/sessionsController';

const router = Router();

// All session management routes are strictly super_admin only
router.use(authenticateToken, requireRole('super_admin'));

router.get('/', asyncAuthHandler(async (req, res) => getActiveSessions(req, res)));
router.get('/user/:userId/summary', asyncAuthHandler(async (req, res) => getUserDossier(req, res)));
router.delete('/:id', asyncAuthHandler(async (req, res) => revokeSessionById(req, res)));
router.post('/revoke-user/:userId', asyncAuthHandler(async (req, res) => revokeAllUserSessions(req, res)));
router.post('/revoke-all-others', asyncAuthHandler(async (req, res) => revokeAllOtherSessions(req, res)));
router.post('/cleanup', asyncAuthHandler(async (req, res) => cleanupOldSessions(req, res)));

export default router;
