import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { get, run } from '../db/database';
import { authenticateToken, AuthRequest, generateToken } from '../middleware/auth';
import { JWT_SECRET } from '../config';
import { logActivity } from '../utils/activityLogger';
import { createUserSession, attachSessionTokenHash } from '../utils/sessionTracker';

const router = Router();

// In-memory QR sessions (cleaned up periodically)
interface QRSession {
  id: string;
  status: 'pending' | 'scanned' | 'confirmed' | 'expired';
  userId?: string;
  createdAt: number;
  expiresAt: number;
}

const qrSessions = new Map<string, QRSession>();
const QR_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_QR_SESSIONS = 1000;

const genAttempts = new Map<string, { count: number; windowStart: number }>();
const GEN_MAX = 30;
const GEN_WINDOW_MS = 10 * 60 * 1000; // 30 generates per 10 min per IP

// Cleanup expired sessions every minute
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of qrSessions) {
    if (now > session.expiresAt) {
      qrSessions.delete(id);
    }
  }
  for (const [ip, entry] of genAttempts) {
    if (now - entry.windowStart > GEN_WINDOW_MS) {
      genAttempts.delete(ip);
    }
  }
}, 60_000);

// Generate QR session token (called by login page)
router.post('/generate', (req: AuthRequest, res: Response) => {
  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  let entry = genAttempts.get(ip);
  if (!entry || now - entry.windowStart > GEN_WINDOW_MS) {
    entry = { count: 0, windowStart: now };
    genAttempts.set(ip, entry);
  }
  if (entry.count >= GEN_MAX) {
    return res.status(429).json({ success: false, error: 'Слишком много запросов на генерацию QR-кода. Попробуйте позже.' });
  }
  entry.count++;

  if (qrSessions.size >= MAX_QR_SESSIONS) {
    for (const [sid, s] of qrSessions) {
      if (now > s.expiresAt) qrSessions.delete(sid);
    }
    if (qrSessions.size >= MAX_QR_SESSIONS) {
      return res.status(429).json({ success: false, error: 'Слишком много активных QR-сессий. Попробуйте позже.' });
    }
  }

  const id = uuidv4();
  const session: QRSession = {
    id,
    status: 'pending',
    createdAt: now,
    expiresAt: now + QR_TTL,
  };
  qrSessions.set(id, session);

  // The QR code URL that mobile will open
  const baseUrl = (process.env.APP_URL || process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const qrUrl = `${baseUrl}/qr-confirm?token=${id}`;

  res.json({ success: true, data: { token: id, url: qrUrl, expiresAt: session.expiresAt } });
});

// Poll QR session status (called by login page every 2s)
router.get('/status/:token', (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  const session = qrSessions.get(token);

  if (!session) {
    return res.json({ success: true, data: { status: 'expired' } });
  }

  if (Date.now() > session.expiresAt) {
    qrSessions.delete(token);
    return res.json({ success: true, data: { status: 'expired' } });
  }

  // If confirmed, return the auth token
  if (session.status === 'confirmed' && session.userId) {
    const user = get('SELECT * FROM users WHERE id = ?', [session.userId]);
    if (user) {
      const roles = user.roles ? user.roles.split(',').map((r: string) => r.trim()) : [user.role];
      const session = createUserSession({ userId: user.id, req, loginMethod: 'qr', rememberMe: true, ttlHours: 24 });
      const authToken = generateToken({ id: user.id, username: user.username, role: user.role, roles }, session.id);
      attachSessionTokenHash(session.id, authToken);
      qrSessions.delete(token);
      logActivity({
        req,
        userId: user.id,
        actorName: user.fullName || user.username,
        type: 'user_login',
        module: 'auth',
        description: `${user.fullName || user.username} вошёл в систему по QR-коду`,
      });
      return res.json({
        success: true,
        data: {
          status: 'confirmed',
          token: authToken,
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            roles,
            avatar: user.avatar,
          },
        },
      });
    }
  }

  res.json({ success: true, data: { status: session.status } });
});

// Mobile scans QR → mark as scanned (requires auth)
router.post('/scan/:token', authenticateToken, (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  const session = qrSessions.get(token);

  if (!session || Date.now() > session.expiresAt) {
    if (session) qrSessions.delete(token);
    return res.status(404).json({ success: false, error: 'QR-код истёк' });
  }

  if (session.status === 'confirmed') {
    return res.status(400).json({ success: false, error: 'QR-код уже использован' });
  }

  if (session.status !== 'pending' && session.status !== 'scanned') {
    return res.status(400).json({ success: false, error: 'QR-код недействителен' });
  }

  session.status = 'scanned';
  res.json({ success: true, data: { status: 'scanned' } });
});

// Mobile confirms login (requires auth — user must be logged in on mobile)
router.post('/confirm/:token', authenticateToken, (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  const session = qrSessions.get(token);

  if (!session || Date.now() > session.expiresAt) {
    if (session) qrSessions.delete(token);
    return res.status(404).json({ success: false, error: 'QR-код истёк' });
  }

  if (session.status === 'confirmed') {
    return res.status(400).json({ success: false, error: 'QR-код уже использован' });
  }

  if (session.status !== 'scanned' && session.status !== 'pending') {
    return res.status(400).json({ success: false, error: 'QR-код недействителен' });
  }

  session.status = 'confirmed';
  session.userId = req.user!.id;
  res.json({ success: true, data: { status: 'confirmed' } });
});

export default router;
