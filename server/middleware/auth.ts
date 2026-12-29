import { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import jwt from 'jsonwebtoken';
import { run } from '../db/database';
import { JWT_SECRET } from '../config';
import { hasAnyRole } from './permissions';
import {
  DecodedJwtPayload,
  validateSessionToken,
  touchSessionActivity,
} from '../utils/sessionTracker';

export const authContext = new AsyncLocalStorage<{ userId: string }>();

// Throttle lastSeen updates — once per user per 60s
const lastSeenCache = new Map<string, number>();
const LAST_SEEN_TTL = 60_000;

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, ts] of lastSeenCache) {
    if (now - ts > LAST_SEEN_TTL * 10) lastSeenCache.delete(id);
  }
}, 300_000);

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
    roles: string[];
    sid?: string;
    iat?: number;
    exp?: number;
  };
  sessionId?: string;
}

export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, error: 'Требуется авторизация' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as DecodedJwtPayload;

    const sessionCheck = validateSessionToken(decoded, token);
    if (!sessionCheck.valid) {
      return res.status(401).json({
        success: false,
        error: sessionCheck.reason || 'Сессия завершена администратором',
        code: 'SESSION_REVOKED',
      });
    }

    if (sessionCheck.role) {
      decoded.role = sessionCheck.role;
      decoded.roles = (sessionCheck.roles && sessionCheck.roles.length > 0)
        ? sessionCheck.roles
        : [sessionCheck.role];
    }

    req.user = decoded;
    req.sessionId = sessionCheck.sessionId || decoded.sid;

    // Update lastSeen at most once per minute per user
    const now = Date.now();
    const lastSeen = lastSeenCache.get(decoded.id) || 0;
    if (now - lastSeen > LAST_SEEN_TTL) {
      lastSeenCache.set(decoded.id, now);
      try { run("UPDATE users SET lastSeen = datetime('now') WHERE id = ?", [decoded.id]); } catch {}
    }

    touchSessionActivity(decoded, token, req);

    return authContext.run({ userId: decoded.id }, () => next());
  } catch (error) {
    return res.status(401).json({ success: false, error: 'Недействительный токен' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Требуется авторизация' });
    }

    // Expand legacy + accept new role names (see permissions.ts)
    const map: Record<string, string[]> = {
      редактор: ['информационный'],
      smm: ['информационный'],
      документовед: ['туризм'],
      мол: ['туризм'],
      информационный: ['редактор', 'smm'],
      туризм: ['документовед', 'мол'],
    };
    const expanded = new Set(roles);
    for (const r of roles) {
      for (const a of map[r] || []) expanded.add(a);
    }

    if (!hasAnyRole(req, ...expanded)) {
      return res.status(403).json({ success: false, error: 'Недостаточно прав' });
    }

    next();
  };
}

export function generateToken(
  user: { id: string; username: string; role: string; roles: string[] },
  sessionId?: string,
) {
  const payload = sessionId ? { ...user, sid: sessionId } : user;
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' });
}
