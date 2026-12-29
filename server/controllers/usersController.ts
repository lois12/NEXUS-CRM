import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { isAdmin } from '../middleware/permissions';
import { logActivity } from '../utils/activityLogger';
import { hashToken, notifyUserSessionsRevoked, recordDeletedUser } from '../utils/sessionTracker';

function hasSuperAdminRole(role?: string | null, roles?: string | string[] | null): boolean {
  if (role === 'super_admin') return true;
  if (Array.isArray(roles)) return roles.some((r) => String(r).trim() === 'super_admin');
  if (typeof roles === 'string' && roles) return roles.split(',').some((r) => r.trim() === 'super_admin');
  return false;
}

export const getAllUsers = (req: AuthRequest, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 200, 500);
    const users = query(`
      SELECT id, username, email, fullName, role, roles, avatar, createdAt, updatedAt
      FROM users ORDER BY createdAt DESC LIMIT ?
    `, [limit]);

    // Parse roles for each user
    const parsed = users.map((u: any) => ({
      ...u,
      roles: u.roles ? u.roles.split(',').map((r: string) => r.trim()) : [u.role],
    }));

    res.json({ success: true, data: parsed });
  } catch (error) {
    console.error('GetAllUsers error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const getUserById = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const user = get('SELECT id, username, email, fullName, role, roles, avatar, createdAt, updatedAt FROM users WHERE id = ?', [id]);

    if (!user) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }

    const roles = (user as any).roles ? (user as any).roles.split(',').map((r: string) => r.trim()) : [(user as any).role];
    res.json({ success: true, data: { ...user, roles } });
  } catch (error) {
    console.error('GetUserById error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const createUser = (req: AuthRequest, res: Response) => {
  try {
    const { username, password, email, fullName, role, roles } = req.body;

    if (!username || !password || !email || !fullName) {
      return res.status(400).json({ success: false, error: 'Все поля обязательны' });
    }

    const existingUser = get('SELECT id FROM users WHERE username = ? OR email = ?', [username, email]);
    if (existingUser) {
      return res.status(400).json({ success: false, error: 'Пользователь уже существует' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const id = uuidv4();
    // Only super_admin can create super_admin; others get 'редактор' default
    const callerRoles = req.user?.roles || [req.user?.role || ''];
    const isCallerSuperAdmin = callerRoles.includes('super_admin');
    let finalRole = role || (roles && roles[0]) || 'редактор';
    let finalRoles = roles ? (Array.isArray(roles) ? roles.join(',') : roles) : finalRole;
    if (!isCallerSuperAdmin && (finalRole === 'super_admin' || (finalRoles && finalRoles.includes('super_admin')))) {
      finalRole = 'редактор';
      finalRoles = 'редактор';
    }

    run('INSERT INTO users (id, username, password, email, fullName, role, roles) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, username, hashedPassword, email, fullName, finalRole, finalRoles]);

    logActivity({
      req,
      userId: req.user?.id || id,
      type: 'user_created',
      module: 'users',
      description: `Создан пользователь «${fullName}» (@${username})`,
    });

    res.status(201).json({
      success: true,
      data: { id, username, email, fullName, role: finalRole, roles: finalRoles.split(',') },
    });
  } catch (error) {
    console.error('CreateUser error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const updateUser = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { fullName, email, role, roles, password } = req.body;

    const user = get('SELECT * FROM users WHERE id = ?', [id]) as any;
    if (!user) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }

    const targetIsSuper = hasSuperAdminRole(user.role, user.roles);
    const reqRolesList: string[] = roles !== undefined
      ? (Array.isArray(roles)
        ? roles.map((r: unknown) => String(r).trim())
        : (typeof roles === 'string' ? roles.split(',').map((r: string) => r.trim()) : []))
      : [];
    const reqSetsSuper = role === 'super_admin' || reqRolesList.includes('super_admin');
    if ((targetIsSuper || reqSetsSuper) && !isAdmin(req)) {
      return res.status(403).json({
        success: false,
        error: 'Только суперадминистратор может изменять или назначать роль super_admin',
      });
    }

    const prevRole = String(user.role || '').trim();
    const prevRolesArr: string[] = user.roles
      ? String(user.roles).split(',').map((r: string) => r.trim()).filter(Boolean)
      : (prevRole ? [prevRole] : []);
    const prevRolesStr = prevRolesArr.join(',');

    let nextRole: string | undefined;
    let nextRolesStr: string | undefined;

    if (roles !== undefined) {
      const cleanRoles = reqRolesList.filter(Boolean);
      if (cleanRoles.length === 0) {
        return res.status(400).json({ success: false, error: 'Укажите хотя бы одну роль' });
      }
      nextRolesStr = cleanRoles.join(',');
      if (role !== undefined && String(role).trim()) {
        nextRole = String(role).trim();
        if (!cleanRoles.includes(nextRole)) {
          nextRolesStr = [nextRole, ...cleanRoles].join(',');
        }
      } else {
        nextRole = cleanRoles[0];
      }
    } else if (role !== undefined) {
      const trimmedRole = String(role).trim();
      if (!trimmedRole) {
        return res.status(400).json({ success: false, error: 'Укажите корректную роль' });
      }
      nextRole = trimmedRole;
      if (trimmedRole === prevRole && prevRolesArr.length > 0) {
        nextRolesStr = prevRolesStr;
      } else if (prevRolesArr.includes(prevRole)) {
        const synced = prevRolesArr.map((r) => (r === prevRole ? trimmedRole : r));
        nextRolesStr = [...new Set(synced)].join(',');
      } else if (prevRolesArr.includes(trimmedRole)) {
        nextRolesStr = prevRolesStr;
      } else {
        nextRolesStr = trimmedRole;
      }
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (fullName !== undefined) { updates.push('fullName = ?'); params.push(fullName); }
    if (email !== undefined) { updates.push('email = ?'); params.push(email); }
    if (nextRole !== undefined) { updates.push('role = ?'); params.push(nextRole); }
    if (nextRolesStr !== undefined) { updates.push('roles = ?'); params.push(nextRolesStr); }
    if (password) { updates.push('password = ?'); params.push(bcrypt.hashSync(password, 10)); }

    updates.push("updatedAt = datetime('now')");
    params.push(id);

    if (updates.length > 1) {
      run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
      if (password) {
        run("UPDATE users SET sessionsRevokedBefore = datetime('now') WHERE id = ?", [id], true);
        run("UPDATE user_sessions SET revokedAt = COALESCE(revokedAt, datetime('now')), revokedBy = ?, revokeReason = 'password_changed' WHERE userId = ? AND revokedAt IS NULL", [req.user?.id || null, id], true);
        notifyUserSessionsRevoked(id, 'Пароль аккаунта был изменён. Войдите снова.');
      }
      const rolesChanged = (role !== undefined || roles !== undefined) && (
        (nextRole !== undefined && nextRole !== prevRole) ||
        (nextRolesStr !== undefined && nextRolesStr !== prevRolesStr)
      );
      if (rolesChanged) {
        try {
          const io = req.app?.get?.('io');
          io?.to(`user:${id}`)?.emit('user:roles-updated');
        } catch { /* best-effort */ }
      }
      logActivity({
        req,
        type: 'user_updated',
        module: 'users',
        description: `Обновлён пользователь «${fullName || user.fullName}» (@${user.username})`,
      });
    }

    res.json({ success: true, message: 'Пользователь обновлен' });
  } catch (error) {
    console.error('UpdateUser error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const uploadAvatar = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ success: false, error: 'Файл не загружен' });
    }

    const user = get('SELECT id FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }

    const avatarUrl = `/uploads/${file.filename}`;
    run("UPDATE users SET avatar = ?, updatedAt = datetime('now') WHERE id = ?", [avatarUrl, id]);

    res.json({ success: true, data: { avatar: avatarUrl } });
  } catch (error) {
    console.error('UploadAvatar error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const updateMyAvatar = (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, error: 'Файл не загружен' });
    }

    const avatarUrl = `/uploads/${file.filename}`;
    run("UPDATE users SET avatar = ?, updatedAt = datetime('now') WHERE id = ?", [avatarUrl, req.user?.id]);

    res.json({ success: true, data: { avatar: avatarUrl } });
  } catch (error) {
    console.error('UpdateMyAvatar error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const updateMyProfile = (req: AuthRequest, res: Response) => {
  try {
    const { fullName, position, about, status, socialLinks, password, currentPassword } = req.body;
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Требуется авторизация' });
    }

    const existingUser = get('SELECT * FROM users WHERE id = ?', [userId]) as any;
    if (!existingUser) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (fullName !== undefined) { updates.push('fullName = ?'); params.push(fullName); }
    if (position !== undefined) { updates.push('position = ?'); params.push(position); }
    if (about !== undefined) { updates.push('about = ?'); params.push(about); }
    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (socialLinks !== undefined) { updates.push('socialLinks = ?'); params.push(JSON.stringify(socialLinks)); }
    if (password) {
      if (typeof currentPassword !== 'string' || !currentPassword || !bcrypt.compareSync(currentPassword, existingUser.password)) {
        return res.status(400).json({ success: false, error: 'Текущий пароль указан неверно' });
      }
      updates.push('password = ?');
      params.push(bcrypt.hashSync(password, 10));
    }

    updates.push("updatedAt = datetime('now')");
    params.push(userId);

    if (updates.length > 1) {
      run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
      if (password) {
        const authHeader = req.headers['authorization'];
        const rawToken = authHeader && authHeader.split(' ')[1];
        const callerTokenHash = rawToken ? hashToken(rawToken) : null;
        const callerSessionId = req.sessionId || undefined;
        run(
          `UPDATE user_sessions
           SET revokedAt = COALESCE(revokedAt, datetime('now')), revokeReason = 'password_changed'
           WHERE userId = ? AND revokedAt IS NULL
             AND (? IS NULL OR id != ?)
             AND (? IS NULL OR tokenHash IS NULL OR tokenHash != ?)`,
          [userId, callerSessionId || null, callerSessionId || '', callerTokenHash, callerTokenHash || ''],
          true,
        );
        notifyUserSessionsRevoked(userId, 'Пароль был изменён. Другие сессии завершены.', callerSessionId, callerTokenHash);
      }
    }

    const user = get('SELECT * FROM users WHERE id = ?', [userId]) as any;
    res.json({ success: true, data: {
      id: user.id, username: user.username, email: user.email, fullName: user.fullName,
      role: user.role, roles: user.roles ? user.roles.split(',') : [user.role],
      avatar: user.avatar, position: user.position, about: user.about,
      status: user.status, socialLinks: (() => { try { return user.socialLinks ? JSON.parse(user.socialLinks) : {}; } catch { return {}; } })(),
      createdAt: user.createdAt, updatedAt: user.updatedAt,
    }});
  } catch (error) {
    console.error('UpdateMyProfile error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteUser = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    if (req.user?.id === id) {
      return res.status(400).json({ success: false, error: 'Нельзя удалить самого себя' });
    }

    const user = get('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }

    if (hasSuperAdminRole((user as any).role, (user as any).roles) && !isAdmin(req)) {
      return res.status(403).json({ success: false, error: 'Только суперадминистратор может удалять super_admin' });
    }

    // Cascade: clean up / reassign related records before deleting user.
    // Many FKs are NOT NULL (senderId, authorId, createdBy) — reassign to the acting admin.
    // silent=true: optional/migration tables may be absent on older schemas
    const actorId = req.user?.id || id;
    const sweep = (sql: string, params: any[]) => run(sql, params, true);

    // Conversations reference users as NOT NULL — reassign ownership
    sweep('UPDATE chat_conversations SET user1Id = ? WHERE user1Id = ?', [actorId, id]);
    sweep('UPDATE chat_conversations SET user2Id = ? WHERE user2Id = ?', [actorId, id]);

    sweep('DELETE FROM kanban_tasks WHERE userId = ?', [id]);
    sweep('DELETE FROM activities WHERE userId = ?', [id]);
    sweep('DELETE FROM idea_comments WHERE authorId = ?', [id]);
    sweep('DELETE FROM idea_attachments WHERE uploadedBy = ?', [id]);
    sweep('DELETE FROM content_comments WHERE authorId = ?', [id]);
    sweep('DELETE FROM content_approvals WHERE approverId = ?', [id]);
    // chat: keep history, scrub author (senderId is NOT NULL)
    sweep("UPDATE chat_messages SET deleted = 1, content = '[Удалено]', senderId = ? WHERE senderId = ?", [actorId, id]);
    sweep('DELETE FROM chat_group_members WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_reads WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_pinned WHERE pinnedBy = ?', [id]);
    sweep('DELETE FROM chat_reactions WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_favorites WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_user_mutes WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_muted WHERE userId = ? OR mutedBy = ?', [id, id]);
    sweep('DELETE FROM chat_hidden WHERE userId = ?', [id]);
    sweep('DELETE FROM chat_poll_votes WHERE userId = ?', [id]);
    sweep('UPDATE chat_polls SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('DELETE FROM vacations WHERE userId = ?', [id]);
    sweep('UPDATE vacations SET approvedBy = NULL WHERE approvedBy = ?', [id]);
    sweep('DELETE FROM notifications WHERE userId = ? OR senderId = ?', [id, id]);
    sweep('DELETE FROM materials WHERE uploadedBy = ?', [id]);
    sweep('DELETE FROM brand_assets WHERE uploadedBy = ?', [id]);
    sweep('DELETE FROM knowledge_attachments WHERE uploadedBy = ?', [id]);
    sweep('DELETE FROM knowledge_base WHERE authorId = ?', [id]);
    sweep('DELETE FROM push_subscriptions WHERE userId = ?', [id]);
    sweep('DELETE FROM user_sessions WHERE userId = ?', [id]);
    recordDeletedUser(id);
    notifyUserSessionsRevoked(id, 'Ваш аккаунт был удалён.');
    sweep('DELETE FROM qr_codes WHERE createdBy = ?', [id]);
    sweep('DELETE FROM image_gen_log WHERE userId = ?', [id]);
    sweep('DELETE FROM feedback_messages WHERE userId = ?', [id]);
    // ownership NOT NULL → reassign to admin so FK allows user delete
    sweep('UPDATE content_posts SET authorId = ? WHERE authorId = ?', [actorId, id]);
    sweep('UPDATE ideas SET authorId = ? WHERE authorId = ?', [actorId, id]);
    sweep('UPDATE lists SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('UPDATE widgets SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('UPDATE registrations SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('UPDATE collage_projects SET ownerId = ? WHERE ownerId = ?', [actorId, id]);
    sweep('UPDATE short_links SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('UPDATE knowledge_attachments SET uploadedBy = NULL WHERE uploadedBy = ?', [id]);
    sweep('UPDATE projects SET createdBy = ? WHERE createdBy = ?', [actorId, id]);
    sweep('UPDATE ideas SET userId = ? WHERE userId = ?', [actorId, id]);
    sweep('DELETE FROM idea_links WHERE userId = ?', [id]);

    // Dynamic fallback: any remaining FK to users → delete child rows
    try {
      const tables = query<{ name: string }>(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
      for (const t of tables) {
        if (t.name === 'users' || t.name === 'schema_migrations') continue;
        let fks: any[] = [];
        try {
          fks = query(`PRAGMA foreign_key_list("${t.name}")`);
        } catch {
          continue;
        }
        for (const fk of fks) {
          if (fk?.table !== 'users') continue;
          const col = fk.from;
          if (!col || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(col)) continue;
          // reassign optional owners, delete pure child rows
          try {
            run(`DELETE FROM "${t.name}" WHERE "${col}" = ?`, [id], true);
          } catch {
            try {
              run(`UPDATE "${t.name}" SET "${col}" = ? WHERE "${col}" = ?`, [actorId, id], true);
            } catch { /* leave it — final DELETE will surface the issue */ }
          }
        }
      }
    } catch (e) {
      console.error('DeleteUser FK sweep warn:', e);
    }

    // Log activity BEFORE deleting user (so userId is still valid)
    logActivity({
      req,
      userId: req.user?.id || actorId,
      type: 'user_deleted',
      module: 'users',
      description: `Удалён пользователь «${(user as any).fullName}» (@${(user as any).username})`,
    });

    run('DELETE FROM users WHERE id = ?', [id]);

    res.json({ success: true, message: 'Пользователь удален' });
  } catch (error) {
    console.error('DeleteUser error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
