import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { get, run } from '../db/database';
import { broadcastAdminSessionEvent } from './adminLive';

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'api';
export type LoginMethod = 'password' | 'qr' | 'legacy';

export interface ParsedUserAgent {
  deviceLabel: string;
  deviceType: DeviceType;
  browser: string;
  os: string;
}

export interface DecodedJwtPayload {
  id: string;
  username: string;
  role: string;
  roles: string[];
  sid?: string;
  iat?: number;
  exp?: number;
}

export interface SessionSocketBridge {
  disconnectSession: (sessionId: string | null, userId: string, reason: string, tokenHash?: string | null) => void;
  disconnectUser: (userId: string, reason: string, exceptSessionId?: string, exceptTokenHash?: string | null) => void;
}

let socketBridge: SessionSocketBridge | null = null;

export function setSessionSocketBridge(bridge: SessionSocketBridge | null): void {
  socketBridge = bridge;
}

export function notifySessionRevoked(sessionId: string | null, userId: string, reason = 'Сессия завершена администратором', tokenHash?: string | null): void {
  try {
    socketBridge?.disconnectSession(sessionId, userId, reason, tokenHash);
  } catch (err) {
    console.error('notifySessionRevoked error:', err);
  }
}

export function notifyUserSessionsRevoked(userId: string, reason = 'Ваши сессии завершены администратором', exceptSessionId?: string, exceptTokenHash?: string | null): void {
  try {
    socketBridge?.disconnectUser(userId, reason, exceptSessionId, exceptTokenHash);
  } catch (err) {
    console.error('notifyUserSessionsRevoked error:', err);
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function extractClientIp(req: any): string {
  if (!req) return '';
  const xff = typeof req.headers?.['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : '';
  const raw =
    xff ||
    (typeof req.ip === 'string' ? req.ip : '') ||
    req.socket?.remoteAddress ||
    '';
  return String(raw).replace(/^::ffff:/, '').slice(0, 64);
}

export function parseSqliteUtcMs(raw?: string | null): number | null {
  if (!raw) return null;
  const iso = /[TzZ]/.test(raw) ? raw : `${raw.replace(' ', 'T')}Z`;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function parseUserAgent(rawUa?: string | null): ParsedUserAgent {
  const ua = String(rawUa || '').trim();
  const lower = ua.toLowerCase();

  if (!ua || /^(node|axios|curl|wget|supertest)/i.test(ua) || lower.includes('supertest')) {
    return {
      deviceLabel: 'API-клиент',
      deviceType: 'api',
      browser: 'API',
      os: 'Сервер / скрипт',
    };
  }

  // OS
  let os = 'Неизвестная ОС';
  let deviceType: DeviceType = 'desktop';
  let mobileHint = '';

  if (/iphone/i.test(ua)) {
    os = 'iOS';
    deviceType = 'mobile';
    mobileHint = 'iPhone';
  } else if (/ipad/i.test(ua)) {
    os = 'iPadOS';
    deviceType = 'tablet';
    mobileHint = 'iPad';
  } else if (/ipod/i.test(ua)) {
    os = 'iOS';
    deviceType = 'mobile';
    mobileHint = 'iPod';
  } else if (/android/i.test(ua)) {
    const m = ua.match(/Android\s+([\d.]+)/i);
    os = m ? `Android ${m[1].split('.')[0]}` : 'Android';
    deviceType = /mobile/i.test(ua) ? 'mobile' : 'tablet';
  } else if (/windows nt 10\.0/i.test(ua)) {
    os = 'Windows 10/11';
    deviceType = 'desktop';
  } else if (/windows/i.test(ua)) {
    os = 'Windows';
    deviceType = 'desktop';
  } else if (/mac os x|macintosh/i.test(ua)) {
    const m = ua.match(/Mac OS X\s+([0-9_]+)/i);
    os = m ? `macOS ${m[1].replace(/_/g, '.')}` : 'macOS';
    deviceType = 'desktop';
  } else if (/cros/i.test(ua)) {
    os = 'ChromeOS';
    deviceType = 'desktop';
  } else if (/linux/i.test(ua)) {
    os = 'Linux';
    deviceType = 'desktop';
  }

  // Browser (order matters: YaBrowser & Edg & OPR include Chrome/Safari)
  let browser = 'Браузер';
  if (/yabrowser/i.test(ua)) browser = 'Яндекс.Браузер';
  else if (/edg(?:a|ios)?\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/firefox\/|fxios\//i.test(ua)) browser = 'Firefox';
  else if (/crios\//i.test(ua)) browser = 'Chrome';
  else if (/chrome\//i.test(ua)) browser = 'Chrome';
  else if (/safari\//i.test(ua)) browser = 'Safari';

  const osDisplay = mobileHint ? `${mobileHint} (${os})` : os;
  const deviceLabel = `${browser} · ${osDisplay}`;

  return { deviceLabel, deviceType, browser, os: osDisplay };
}

let lastCleanupAt = 0;
function maybeCleanupOldSessions(): void {
  const now = Date.now();
  if (now - lastCleanupAt < 60 * 60 * 1000) return; // once per hour
  lastCleanupAt = now;
  try {
    run(
      `DELETE FROM user_sessions
       WHERE (revokedAt IS NOT NULL AND revokedAt < datetime('now', '-45 days'))
          OR (expiresAt IS NOT NULL AND expiresAt < datetime('now', '-30 days'))`,
      [],
      true,
    );
  } catch { /* table might not exist yet during early bootstrap */ }
}

export function createUserSession(params: {
  userId: string;
  req?: any;
  loginMethod?: LoginMethod;
  rememberMe?: boolean;
  ttlHours?: number;
}): { id: string; expiresAt: string } {
  const id = uuidv4();
  const ttlHours = params.ttlHours ?? 24;
  const nowMs = Date.now();
  const expiresDate = new Date(nowMs + ttlHours * 3600 * 1000);
  const expiresAt = expiresDate.toISOString().replace('T', ' ').slice(0, 19);

  const ua = String(params.req?.headers?.['user-agent'] || '').slice(0, 300);
  const parsed = parseUserAgent(ua);
  const ip = extractClientIp(params.req);
  const loginMethod: LoginMethod = params.loginMethod || 'password';
  const rememberMe = params.rememberMe === false ? 0 : 1;

  try {
    run(
      `INSERT INTO user_sessions
        (id, userId, tokenHash, deviceLabel, deviceType, browser, os, userAgent, ip, loginMethod, rememberMe, createdAt, expiresAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
      [
        id,
        params.userId,
        null,
        parsed.deviceLabel,
        parsed.deviceType,
        parsed.browser,
        parsed.os,
        ua,
        ip,
        loginMethod,
        rememberMe,
        expiresAt,
      ],
      true,
    );
    // Store precise ms timestamp so a fresh login in the same second as a global revoke is accepted
    const createdIso = new Date(nowMs).toISOString();
    run(`UPDATE user_sessions SET createdAt = ? WHERE id = ?`, [createdIso, id], true);
    maybeCleanupOldSessions();

    const uRow = get<any>(
      'SELECT fullName, username, avatar, role, position FROM users WHERE id = ?',
      [params.userId],
    );
    broadcastAdminSessionEvent({
      reason: 'login',
      userId: params.userId,
      sessionId: id,
      session: {
        id,
        userId: params.userId,
        userName: uRow?.fullName || uRow?.username || 'Пользователь',
        username: uRow?.username || '',
        avatar: uRow?.avatar || '',
        role: uRow?.role || '',
        position: uRow?.position || '',
        deviceLabel: parsed.deviceLabel,
        deviceType: parsed.deviceType,
        browser: parsed.browser,
        os: parsed.os,
        userAgent: ua,
        ip,
        loginMethod,
        rememberMe: Boolean(rememberMe),
        createdAt: createdIso,
        lastActiveAt: createdIso,
        expiresAt,
        revokedAt: null,
        revokedBy: null,
        revokedByName: null,
        revokeReason: '',
        revokeReasonLabel: '',
        isActive: true,
        isExpired: false,
        isOnline: true,
        isCurrent: false,
      },
    });
  } catch (err) {
    console.error('createUserSession error:', err);
  }

  return { id, expiresAt };
}

export function attachSessionTokenHash(sessionId: string, token: string): void {
  if (!sessionId || !token) return;
  try {
    run('UPDATE user_sessions SET tokenHash = ? WHERE id = ?', [hashToken(token), sessionId], true);
  } catch { /* ignore */ }
}

export function recordDeletedUser(userId: string): void {
  try {
    const row = get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['deletedUserIds']);
    let list: string[] = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) list = parsed.filter((x) => typeof x === 'string');
      } catch { /* ignore */ }
    }
    if (!list.includes(userId)) list.push(userId);
    const trimmed = list.slice(-500);
    run(
      `INSERT INTO app_settings (key, value, updatedAt) VALUES ('deletedUserIds', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = datetime('now')`,
      [JSON.stringify(trimmed)],
      true,
    );
  } catch { /* ignore */ }
}

function isDeletedUser(userId: string): boolean {
  try {
    const row = get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['deletedUserIds']);
    if (!row?.value) return false;
    const list = JSON.parse(row.value);
    return Array.isArray(list) && list.includes(userId);
  } catch {
    return false;
  }
}

export function validateSessionToken(decoded: DecodedJwtPayload, token: string): {
  valid: boolean;
  sessionId?: string;
  reason?: string;
  role?: string;
  roles?: string[];
} {
  try {
    const userRow = get<{ id: string; role: string | null; roles: string | null; sessionsRevokedBefore: string | null }>(
      'SELECT id, role, roles, sessionsRevokedBefore FROM users WHERE id = ?',
      [decoded.id],
    );
    const freshRole = userRow?.role || undefined;
    const freshRoles = userRow
      ? (userRow.roles
        ? userRow.roles.split(',').map((r: string) => r.trim()).filter(Boolean)
        : (userRow.role ? [userRow.role] : []))
      : undefined;

    if (decoded.sid) {
      // Tracked session tokens require a live user and an active session row
      if (!userRow) {
        return { valid: false, reason: 'Пользователь не найден' };
      }
      const sess = get<{ id: string; revokedAt: string | null; expiresAt: string | null; createdAt: string | null }>(
        'SELECT id, revokedAt, expiresAt, createdAt FROM user_sessions WHERE id = ?',
        [decoded.sid],
      );
      if (!sess) {
        return { valid: false, reason: 'Сессия не найдена' };
      }
      if (sess.revokedAt) {
        return { valid: false, reason: 'Сессия завершена администратором' };
      }
      if (sess.expiresAt) {
        const expMs = parseSqliteUtcMs(sess.expiresAt);
        if (expMs && Date.now() > expMs) {
          return { valid: false, reason: 'Срок действия сессии истёк' };
        }
      }
      // If user had a global revoke cutoff, allow only sessions created AFTER the cutoff
      if (userRow.sessionsRevokedBefore) {
        const cutoffMs = parseSqliteUtcMs(userRow.sessionsRevokedBefore);
        const sessCreatedMs = parseSqliteUtcMs(sess.createdAt);
        if (cutoffMs && sessCreatedMs && sessCreatedMs <= cutoffMs) {
          return { valid: false, reason: 'Сессия завершена администратором' };
        }
      }
      return { valid: true, sessionId: sess.id, role: freshRole, roles: freshRoles };
    }

    // Legacy JWT without sid (issued before deploy or via generateToken() in tests)
    if (!userRow && isDeletedUser(decoded.id)) {
      return { valid: false, reason: 'Аккаунт удалён' };
    }

    if (userRow?.sessionsRevokedBefore) {
      const cutoffMs = parseSqliteUtcMs(userRow.sessionsRevokedBefore);
      if (cutoffMs && decoded.iat && decoded.iat * 1000 <= cutoffMs) {
        return { valid: false, reason: 'Сессия завершена администратором' };
      }
    }

    if (token) {
      const th = hashToken(token);
      const legacyRow = get<{ id: string; revokedAt: string | null }>(
        'SELECT id, revokedAt FROM user_sessions WHERE tokenHash = ? ORDER BY rowid DESC LIMIT 1',
        [th],
      );
      if (legacyRow) {
        if (legacyRow.revokedAt) {
          return { valid: false, reason: 'Сессия завершена администратором' };
        }
        return { valid: true, sessionId: legacyRow.id, role: freshRole, roles: freshRoles };
      }
    }

    return freshRole ? { valid: true, role: freshRole, roles: freshRoles } : { valid: true };
  } catch (err) {
    // Never break auth on transient DB error in older schema
    console.error('validateSessionToken error:', err);
    return { valid: true };
  }
}

// Throttle session lastActiveAt updates — once per 45s per session
const sessionTouchCache = new Map<string, number>();
const TOUCH_TTL_MS = 45_000;

setInterval(() => {
  const now = Date.now();
  for (const [k, ts] of sessionTouchCache) {
    if (now - ts > TOUCH_TTL_MS * 4) sessionTouchCache.delete(k);
  }
}, 300_000);

export function touchSessionActivity(decoded: DecodedJwtPayload, token: string, req: any): void {
  try {
    const ip = extractClientIp(req);
    const now = Date.now();

    if (decoded.sid) {
      const last = sessionTouchCache.get(decoded.sid) || 0;
      if (now - last <= TOUCH_TTL_MS) return;
      sessionTouchCache.set(decoded.sid, now);
      run(
        `UPDATE user_sessions SET lastActiveAt = datetime('now'), ip = COALESCE(NULLIF(?, ''), ip)
         WHERE id = ? AND revokedAt IS NULL`,
        [ip, decoded.sid],
        true,
      );
      return;
    }

    // Legacy JWT without sid — register/update once per 45s so existing prod sessions appear in admin panel
    if (!token) return;
    const th = hashToken(token);
    const last = sessionTouchCache.get(th) || 0;
    if (now - last <= TOUCH_TTL_MS) return;
    sessionTouchCache.set(th, now);

    // Only insert legacy session if the user actually exists in DB (protects unit tests with fake user IDs)
    const exists = get<{ id: string }>('SELECT id FROM users WHERE id = ?', [decoded.id]);
    if (!exists) return;

    const existing = get<{ id: string; revokedAt: string | null }>(
      'SELECT id, revokedAt FROM user_sessions WHERE tokenHash = ? ORDER BY rowid DESC LIMIT 1',
      [th],
    );
    if (existing) {
      if (!existing.revokedAt) {
        run(
          `UPDATE user_sessions SET lastActiveAt = datetime('now'), ip = COALESCE(NULLIF(?, ''), ip)
           WHERE id = ?`,
          [ip, existing.id],
          true,
        );
      }
    } else {
      const ua = String(req?.headers?.['user-agent'] || '').slice(0, 300);
      const parsed = parseUserAgent(ua);
      const expStr = decoded.exp
        ? new Date(decoded.exp * 1000).toISOString().replace('T', ' ').slice(0, 19)
        : null;
      run(
        `INSERT INTO user_sessions
          (id, userId, tokenHash, deviceLabel, deviceType, browser, os, userAgent, ip, loginMethod, rememberMe, expiresAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'legacy', 1, ?)`,
        [uuidv4(), decoded.id, th, parsed.deviceLabel, parsed.deviceType, parsed.browser, parsed.os, ua, ip, expStr],
        true,
      );
    }
  } catch { /* never fail request */ }
}

export function revokeCurrentSession(decoded: DecodedJwtPayload | undefined, token: string | undefined, reason = 'logout'): void {
  if (!decoded) return;
  try {
    if (decoded.sid) {
      run(
        `UPDATE user_sessions SET revokedAt = COALESCE(revokedAt, datetime('now')), revokeReason = CASE WHEN revokeReason = '' THEN ? ELSE revokeReason END
         WHERE id = ?`,
        [reason, decoded.sid],
        true,
      );
      broadcastAdminSessionEvent({ reason: 'logout', userId: decoded.id, sessionId: decoded.sid });
      return;
    }
    if (token) {
      const th = hashToken(token);
      run(
        `UPDATE user_sessions SET revokedAt = COALESCE(revokedAt, datetime('now')), revokeReason = CASE WHEN revokeReason = '' THEN ? ELSE revokeReason END
         WHERE tokenHash = ?`,
        [reason, th],
        true,
      );
      broadcastAdminSessionEvent({ reason: 'logout', userId: decoded.id, sessionId: null });
    }
  } catch { /* ignore */ }
}
