import { Response } from 'express';
import { query, get, run, transaction } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { logActivity } from '../utils/activityLogger';
import {
  hashToken,
  parseSqliteUtcMs,
  notifySessionRevoked,
  notifyUserSessionsRevoked,
} from '../utils/sessionTracker';
import { broadcastAdminSessionEvent, getLiveOnlineUserIds } from '../utils/adminLive';

const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Krasnoyarsk';
const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 min

const REVOKE_REASON_LABELS: Record<string, string> = {
  logout: 'Выход пользователя',
  admin_revoked: 'Завершено администратором',
  admin_revoke_user: 'Все сессии пользователя завершены',
  admin_revoke_all: 'Массовый сброс сессий администратором',
  password_changed: 'Смена пароля',
  legacy_revoked: 'Завершено администратором',
};

function getCallerTokenHash(req: AuthRequest): string | null {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  return token ? hashToken(token) : null;
}

/**
 * GET /api/sessions — list active / revoked sessions across all users (super_admin only)
 */
export const getActiveSessions = (req: AuthRequest, res: Response) => {
  try {
    const statusParam = String(req.query.status || 'active'); // active | revoked | expired | all
    const userId = req.query.userId && req.query.userId !== 'all' ? String(req.query.userId) : '';
    const search = req.query.search ? String(req.query.search).trim() : '';
    const limit = Math.min(Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100), 300);
    const offset = Math.max(0, parseInt(String(req.query.offset || '0'), 10) || 0);

    const now = Date.now();
    const currentSessionId = req.sessionId || req.user?.sid || null;
    const currentTokenHash = getCallerTokenHash(req);

    const conds: string[] = ['1=1'];
    const params: any[] = [];

    if (userId) {
      conds.push('s.userId = ?');
      params.push(userId);
    }

    if (statusParam === 'active') {
      conds.push("s.revokedAt IS NULL AND (s.expiresAt IS NULL OR s.expiresAt > datetime('now'))");
    } else if (statusParam === 'revoked') {
      conds.push('s.revokedAt IS NOT NULL');
    } else if (statusParam === 'expired') {
      conds.push("s.revokedAt IS NULL AND s.expiresAt IS NOT NULL AND s.expiresAt <= datetime('now')");
    }

    if (search) {
      const like = `%${search}%`;
      conds.push(
        '(u.fullName LIKE ? OR u.username LIKE ? OR s.deviceLabel LIKE ? OR s.browser LIKE ? OR s.os LIKE ? OR s.ip LIKE ?)',
      );
      params.push(like, like, like, like, like, like);
    }

    const whereSql = conds.join(' AND ');

    const totalRow = get<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM user_sessions s
       LEFT JOIN users u ON s.userId = u.id
       WHERE ${whereSql}`,
      params,
    );
    const total = totalRow?.count || 0;

    const rows = query<any>(
      `SELECT s.id, s.userId, s.tokenHash, s.deviceLabel, s.deviceType, s.browser, s.os,
              s.userAgent, s.ip, s.loginMethod, s.rememberMe, s.createdAt, s.lastActiveAt,
              s.expiresAt, s.revokedAt, s.revokedBy, s.revokeReason,
              u.fullName as userName, u.username, u.avatar, u.role, u.position, u.lastSeen,
              rb.fullName as revokedByName
       FROM user_sessions s
       LEFT JOIN users u ON s.userId = u.id
       LEFT JOIN users rb ON s.revokedBy = rb.id
       WHERE ${whereSql}
       ORDER BY
         CASE WHEN s.revokedAt IS NULL AND (s.expiresAt IS NULL OR s.expiresAt > datetime('now')) THEN 0 ELSE 1 END,
         COALESCE(s.lastActiveAt, s.createdAt) DESC,
         s.rowid DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    const sessions = rows.map((r) => {
      const expMs = parseSqliteUtcMs(r.expiresAt);
      const revokedMs = parseSqliteUtcMs(r.revokedAt);
      const lastActiveMs = parseSqliteUtcMs(r.lastActiveAt) || parseSqliteUtcMs(r.createdAt);
      const isExpired = !r.revokedAt && expMs !== null && now > expMs;
      const isActive = !r.revokedAt && !isExpired;
      const isOnline = isActive && lastActiveMs !== null && now - lastActiveMs <= ONLINE_WINDOW_MS;
      const isCurrent =
        (currentSessionId !== null && r.id === currentSessionId) ||
        (currentTokenHash !== null && r.tokenHash === currentTokenHash);

      const revokeCode = r.revokeReason || '';
      return {
        id: r.id,
        userId: r.userId,
        userName: r.userName || 'Удалённый пользователь',
        username: r.username || '',
        avatar: r.avatar || '',
        role: r.role || '',
        position: r.position || '',
        deviceLabel: r.deviceLabel || 'Неизвестное устройство',
        deviceType: r.deviceType || 'desktop',
        browser: r.browser || '',
        os: r.os || '',
        userAgent: r.userAgent || '',
        ip: r.ip || '',
        loginMethod: r.loginMethod || 'password',
        rememberMe: Boolean(r.rememberMe),
        createdAt: r.createdAt,
        lastActiveAt: r.lastActiveAt,
        expiresAt: r.expiresAt || null,
        revokedAt: r.revokedAt || null,
        revokedBy: r.revokedBy || null,
        revokedByName: r.revokedByName || null,
        revokeReason: revokeCode,
        revokeReasonLabel: REVOKE_REASON_LABELS[revokeCode] || revokeCode,
        isActive,
        isExpired,
        isOnline,
        isCurrent,
      };
    });

    // Global KPI stats
    const statRow = get<any>(
      `SELECT
         COUNT(*) as activeCount,
         COUNT(DISTINCT userId) as uniqueUsersCount,
         SUM(CASE WHEN lastActiveAt >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END) as onlineNowCount
       FROM user_sessions
       WHERE revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > datetime('now'))`,
    );

    const revokedTodayRow = get<{ count: number }>(
      `SELECT COUNT(*) as count FROM user_sessions WHERE revokedAt IS NOT NULL AND revokedAt >= date('now')`,
    );

    const totalUsersRow = get<{ count: number }>('SELECT COUNT(*) as count FROM users');

    // Per-user breakdown (all users + active session counts)
    const users = query<any>(
      `SELECT id, username, fullName, avatar, role, position, lastSeen FROM users ORDER BY fullName ASC`,
    );
    const activeAgg = query<any>(
      `SELECT userId,
              COUNT(*) as activeCount,
              SUM(CASE WHEN lastActiveAt >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END) as onlineCount,
              MAX(lastActiveAt) as lastActiveAt
       FROM user_sessions
       WHERE revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > datetime('now'))
       GROUP BY userId`,
    );
    const aggMap = new Map<string, any>();
    for (const r of activeAgg) aggMap.set(r.userId, r);

    const liveOnlineSet = new Set(getLiveOnlineUserIds());
    const byUser = users
      .map((u) => {
        const a = aggMap.get(u.id) || {};
        const lastSeenMs = parseSqliteUtcMs(u.lastSeen);
        const lastActMs = parseSqliteUtcMs(a.lastActiveAt);
        const online =
          liveOnlineSet.has(u.id) ||
          Number(a.onlineCount || 0) > 0 ||
          (lastSeenMs !== null && now - lastSeenMs <= ONLINE_WINDOW_MS);
        return {
          userId: u.id,
          fullName: u.fullName || u.username,
          username: u.username,
          avatar: u.avatar || '',
          role: u.role || '',
          position: u.position || '',
          online,
          activeCount: Number(a.activeCount || 0),
          lastActiveAt: a.lastActiveAt || u.lastSeen || null,
        };
      })
      .sort((a, b) => {
        if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.fullName.localeCompare(b.fullName, 'ru');
      });

    res.json({
      success: true,
      data: {
        sessions,
        total,
        limit,
        offset,
        stats: {
          activeSessions: Number(statRow?.activeCount || 0),
          onlineNow: Number(statRow?.onlineNowCount || 0),
          uniqueUsers: Number(statRow?.uniqueUsersCount || 0),
          revokedToday: Number(revokedTodayRow?.count || 0),
          totalUsers: Number(totalUsersRow?.count || 0),
        },
        byUser,
        timezone: REPORT_TZ,
      },
    });
  } catch (error) {
    console.error('GetActiveSessions error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/**
 * DELETE /api/sessions/:id — force-terminate a specific session (super_admin only)
 */
export const revokeSessionById = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const session = get<any>(
      `SELECT s.*, COALESCE(u.fullName, u.username, 'Пользователь') as targetUserName
       FROM user_sessions s
       LEFT JOIN users u ON s.userId = u.id
       WHERE s.id = ?`,
      [id],
    );
    if (!session) {
      throw new HttpError(404, 'Сессия не найдена');
    }

    const actorId = req.user!.id;
    if (!session.revokedAt) {
      run(
        `UPDATE user_sessions
         SET revokedAt = datetime('now'), revokedBy = ?, revokeReason = 'admin_revoked'
         WHERE id = ?`,
        [actorId, id],
        true,
      );
      notifySessionRevoked(id, session.userId, 'Ваша сессия завершена администратором', session.tokenHash);
      broadcastAdminSessionEvent({ reason: 'revoked', userId: session.userId, sessionId: id });
      logActivity({
        req,
        type: 'session_revoked',
        module: 'admin',
        description: `Завершена сессия пользователя «${session.targetUserName}» (${session.deviceLabel || 'устройство'}${session.ip ? `, IP ${session.ip}` : ''})`,
      });
    }

    res.json({ success: true, message: 'Сессия завершена' });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('RevokeSessionById error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/**
 * POST /api/sessions/revoke-user/:userId — force-terminate ALL sessions of a user (super_admin only)
 */
export const revokeAllUserSessions = (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const targetUser = get<{ id: string; fullName: string; username: string }>(
      'SELECT id, fullName, username FROM users WHERE id = ?',
      [userId],
    );
    if (!targetUser) {
      throw new HttpError(404, 'Пользователь не найден');
    }

    const actorId = req.user!.id;
    const keepCurrent = req.query.keepCurrent === 'true' && req.user?.id === userId;
    const exceptCurrent = keepCurrent ? (req.sessionId || req.user?.sid || null) : null;
    const exceptTokenHash = keepCurrent ? getCallerTokenHash(req) : null;

    const activeRows = query<{ id: string; tokenHash: string | null }>(
      `SELECT id, tokenHash FROM user_sessions
       WHERE userId = ? AND revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > datetime('now'))`,
      [userId],
    );

    const toRevokeIds = activeRows
      .filter((r) => {
        if (exceptCurrent && r.id === exceptCurrent) return false;
        if (exceptTokenHash && r.tokenHash === exceptTokenHash) return false;
        return true;
      })
      .map((r) => r.id);

    transaction(() => {
      if (!keepCurrent) {
        // Cutoff blocks even legacy tokens without sid
        run("UPDATE users SET sessionsRevokedBefore = ? WHERE id = ?", [new Date().toISOString(), userId], true);
      }
      for (const sid of toRevokeIds) {
        run(
          `UPDATE user_sessions
           SET revokedAt = datetime('now'), revokedBy = ?, revokeReason = 'admin_revoke_user'
           WHERE id = ?`,
          [actorId, sid],
          true,
        );
      }
    });

    notifyUserSessionsRevoked(
      userId,
      'Все ваши сессии завершены администратором',
      exceptCurrent || undefined,
      exceptTokenHash,
    );
    broadcastAdminSessionEvent({ reason: 'revoked_user', userId });

    logActivity({
      req,
      type: 'user_sessions_revoked',
      module: 'admin',
      description: `Завершены сессии пользователя «${targetUser.fullName || targetUser.username}» (${toRevokeIds.length})`,
    });

    res.json({
      success: true,
      message: `Завершено сессий: ${toRevokeIds.length}`,
      data: { revokedCount: toRevokeIds.length },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('RevokeAllUserSessions error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/**
 * POST /api/sessions/revoke-all-others — force-terminate all active sessions except caller's current one (super_admin only)
 */
export const revokeAllOtherSessions = (req: AuthRequest, res: Response) => {
  try {
    const actorId = req.user!.id;
    const currentSessionId = req.sessionId || req.user?.sid || null;
    const currentTokenHash = getCallerTokenHash(req);

    const activeRows = query<{ id: string; userId: string; tokenHash: string | null }>(
      `SELECT id, userId, tokenHash FROM user_sessions
       WHERE revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > datetime('now'))`,
    );

    const toRevoke = activeRows.filter((r) => {
      if (currentSessionId && r.id === currentSessionId) return false;
      if (currentTokenHash && r.tokenHash === currentTokenHash) return false;
      return true;
    });

    const affectedUserIds = new Set<string>();
    for (const r of toRevoke) {
      affectedUserIds.add(r.userId);
    }

    transaction(() => {
      for (const r of toRevoke) {
        run(
          `UPDATE user_sessions
           SET revokedAt = datetime('now'), revokedBy = ?, revokeReason = 'admin_revoke_all'
           WHERE id = ?`,
          [actorId, r.id],
          true,
        );
      }
      // Also set sessionsRevokedBefore for every user except the current super_admin
      run(
        `UPDATE users SET sessionsRevokedBefore = ? WHERE id != ?`,
        [new Date().toISOString(), actorId],
        true,
      );
    });

    for (const uid of affectedUserIds) {
      notifyUserSessionsRevoked(uid, 'Все сессии были завершены администратором');
    }
    broadcastAdminSessionEvent({ reason: 'revoked_all' });

    logActivity({
      req,
      type: 'all_sessions_revoked',
      module: 'admin',
      description: `Завершены все остальные активные сессии в системе (${toRevoke.length})`,
    });

    res.json({
      success: true,
      message: `Завершено сессий: ${toRevoke.length}`,
      data: { revokedCount: toRevoke.length },
    });
  } catch (error) {
    console.error('RevokeAllOtherSessions error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/**
 * POST /api/sessions/cleanup — delete old revoked/expired session records (>7 days, or all revoked older than 1 day) (super_admin only)
 */
export const cleanupOldSessions = (req: AuthRequest, res: Response) => {
  try {
    const olderThanDays = Math.min(Math.max(0, parseInt(String(req.body?.olderThanDays ?? '7'), 10) || 0), 365);
    const countRow = get<{ count: number }>(
      `SELECT COUNT(*) as count FROM user_sessions
       WHERE (revokedAt IS NOT NULL AND revokedAt <= datetime('now', ?))
          OR (revokedAt IS NULL AND expiresAt IS NOT NULL AND expiresAt <= datetime('now', ?))`,
      [`-${olderThanDays} days`, `-${olderThanDays} days`],
    );
    const count = countRow?.count || 0;

    if (count > 0) {
      run(
        `DELETE FROM user_sessions
         WHERE (revokedAt IS NOT NULL AND revokedAt <= datetime('now', ?))
            OR (revokedAt IS NULL AND expiresAt IS NOT NULL AND expiresAt <= datetime('now', ?))`,
        [`-${olderThanDays} days`, `-${olderThanDays} days`],
        true,
      );
      logActivity({
        req,
        type: 'sessions_cleaned',
        module: 'admin',
        description: `Очищена история завершённых сессий (удалено записей: ${count})`,
      });
      broadcastAdminSessionEvent({ reason: 'cleanup' });
    }

    res.json({ success: true, data: { deletedCount: count } });
  } catch (error) {
    console.error('CleanupOldSessions error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

function safeQuery<T = any>(sql: string, params: any[] = []): T[] {
  try {
    return query<T>(sql, params);
  } catch {
    return [];
  }
}

function safeGet<T = any>(sql: string, params: any[] = []): T | null {
  try {
    return get<T>(sql, params);
  } catch {
    return null;
  }
}

/**
 * GET /api/sessions/user/:userId/summary — unified employee dossier (super_admin only)
 */
export const getUserDossier = (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!userId) {
      throw new HttpError(400, 'Не указан идентификатор пользователя');
    }

    // SELECT * never fails if an optional column is missing on older VPS schemas
    const user = safeGet<any>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      throw new HttpError(404, 'Пользователь не найден');
    }

    const now = Date.now();
    const currentSessionId = req.sessionId || req.user?.sid || null;
    const currentTokenHash = getCallerTokenHash(req);

    // Active sessions of this user (no JOIN needed — user already loaded via SELECT *)
    const sessionRows = safeQuery<any>(
      `SELECT * FROM user_sessions
       WHERE userId = ? AND revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > datetime('now'))
       ORDER BY COALESCE(lastActiveAt, createdAt) DESC, rowid DESC`,
      [userId],
    );

    const sessions = sessionRows.map((r) => {
      const lastActiveMs = parseSqliteUtcMs(r.lastActiveAt) || parseSqliteUtcMs(r.createdAt);
      const isOnline = lastActiveMs !== null && now - lastActiveMs <= ONLINE_WINDOW_MS;
      const isCurrent =
        (currentSessionId !== null && r.id === currentSessionId) ||
        (currentTokenHash !== null && r.tokenHash === currentTokenHash);
      return {
        id: r.id,
        userId: r.userId,
        userName: user.fullName || user.username,
        username: user.username,
        avatar: user.avatar || '',
        role: user.role || '',
        position: user.position || '',
        deviceLabel: r.deviceLabel || 'Неизвестное устройство',
        deviceType: r.deviceType || 'desktop',
        browser: r.browser || '',
        os: r.os || '',
        userAgent: r.userAgent || '',
        ip: r.ip || '',
        loginMethod: r.loginMethod || 'password',
        rememberMe: Boolean(r.rememberMe),
        createdAt: r.createdAt,
        lastActiveAt: r.lastActiveAt,
        expiresAt: r.expiresAt || null,
        revokedAt: null,
        revokedBy: null,
        revokedByName: null,
        revokeReason: '',
        revokeReasonLabel: '',
        isActive: true,
        isExpired: false,
        isOnline,
        isCurrent,
      };
    });

    // Recent 12 activities — SELECT * tolerates missing module/actorName/ip on older schemas
    const activityRows = safeQuery<any>(
      `SELECT * FROM activities
       WHERE userId = ?
       ORDER BY createdAt DESC, rowid DESC
       LIMIT 12`,
      [userId],
    );

    const recentActivities = activityRows.map((a) => ({
      id: a.id,
      type: a.type || '',
      module: a.module || 'other',
      description: a.description || '',
      userId: a.userId,
      actorName: a.actorName || user.fullName || user.username,
      userName: a.actorName || user.fullName || user.username,
      username: user.username,
      avatar: user.avatar || null,
      role: user.role || null,
      position: user.position || null,
      ip: a.ip || '',
      createdAt: a.createdAt,
    }));

    // Activity totals (safe even if activities is empty or legacy)
    const actStatsRow = safeGet<any>(
      `SELECT
         COUNT(*) as totalActions,
         SUM(CASE WHEN type = 'user_login' THEN 1 ELSE 0 END) as logins,
         SUM(CASE WHEN type = 'user_logout' THEN 1 ELSE 0 END) as logouts,
         SUM(CASE WHEN type IN ('file_uploaded', 'material_uploaded') THEN 1 ELSE 0 END) as uploads
       FROM activities WHERE userId = ?`,
      [userId],
    );

    // Created content: posts, registrations, files (SELECT * tolerates optional columns)
    const postsCountRow = safeGet<{ count: number }>('SELECT COUNT(*) as count FROM content_posts WHERE authorId = ?', [userId]);
    const posts = safeQuery<any>(
      `SELECT * FROM content_posts WHERE authorId = ? ORDER BY createdAt DESC LIMIT 5`,
      [userId],
    ).map((p) => ({
      id: p.id,
      title: p.title || 'Без названия',
      platform: p.platform || '',
      platforms: p.platforms || '',
      status: p.status || '',
      scheduledDate: p.scheduledDate || p.scheduledAt || null,
      createdAt: p.createdAt,
    }));

    const regsCountRow = safeGet<{ count: number }>('SELECT COUNT(*) as count FROM registrations WHERE createdBy = ?', [userId]);
    const registrations = safeQuery<any>(
      `SELECT * FROM registrations WHERE createdBy = ? ORDER BY createdAt DESC LIMIT 5`,
      [userId],
    ).map((r) => ({
      id: r.id,
      title: r.title || 'Без названия',
      eventDate: r.eventDate || null,
      status: r.status || '',
      createdAt: r.createdAt,
    }));

    const filesCountRow = safeGet<{ count: number }>('SELECT COUNT(*) as count FROM materials WHERE uploadedBy = ?', [userId]);
    const files = safeQuery<any>(
      `SELECT * FROM materials WHERE uploadedBy = ? ORDER BY createdAt DESC LIMIT 5`,
      [userId],
    ).map((f) => ({
      id: f.id,
      name: f.name || 'Файл',
      type: f.type || '',
      size: Number(f.size || 0),
      url: f.url || '',
      createdAt: f.createdAt,
    }));

    const tasksCountRow = safeGet<{ count: number }>('SELECT COUNT(*) as count FROM kanban_tasks WHERE userId = ?', [userId]);

    const liveOnline = new Set(getLiveOnlineUserIds()).has(userId);
    const lastSeenMs = parseSqliteUtcMs(user.lastSeen);
    const online = liveOnline || (lastSeenMs !== null && now - lastSeenMs <= ONLINE_WINDOW_MS);

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username || '',
          email: user.email || '',
          fullName: user.fullName || user.username || 'Сотрудник',
          role: user.role || '',
          roles: user.roles ? String(user.roles).split(',').map((r: string) => r.trim()).filter(Boolean) : [user.role].filter(Boolean),
          avatar: user.avatar || '',
          position: user.position || '',
          about: user.about || '',
          status: user.status || '',
          lastSeen: user.lastSeen || null,
          createdAt: user.createdAt || null,
          online,
          sessionsRevokedBefore: user.sessionsRevokedBefore || null,
        },
        counts: {
          totalActions: Number(actStatsRow?.totalActions || 0),
          logins: Number(actStatsRow?.logins || 0),
          logouts: Number(actStatsRow?.logouts || 0),
          uploads: Number(actStatsRow?.uploads || 0),
          posts: Number(postsCountRow?.count || 0),
          registrations: Number(regsCountRow?.count || 0),
          files: Number(filesCountRow?.count || 0),
          tasks: Number(tasksCountRow?.count || 0),
          activeSessions: sessions.length,
        },
        sessions,
        recentActivities,
        createdContent: {
          posts,
          registrations,
          files,
        },
        timezone: REPORT_TZ,
      },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('GetUserDossier error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
