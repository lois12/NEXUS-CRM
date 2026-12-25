import { Response } from 'express';
import { query, get } from '../db/database';
import { AuthRequest } from '../middleware/auth';

const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Krasnoyarsk';

function dayStartUtc(dateStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const probe = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(probe.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(probe).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
  );
  const localMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour === '24' ? '0' : parts.hour),
    Number(parts.minute),
  );
  const offsetMs = localMs - probe.getTime();
  return new Date(probe.getTime() - offsetMs).toISOString().replace('T', ' ').slice(0, 19);
}

function nextDayStartUtc(dateStr: string): string | null {
  const start = dayStartUtc(dateStr);
  if (!start) return null;
  const d = new Date(start.replace(' ', 'T') + 'Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function inferModule(type: string, mod?: string | null): string {
  if (mod) return mod;
  const t = String(type || '').toLowerCase();
  if (t === 'user_login' || t === 'user_logout') return 'auth';
  if (t.startsWith('post_')) return 'content';
  if (t.startsWith('material_') || t.startsWith('file_')) return 'materials';
  if (t.startsWith('registration_') || t.startsWith('submission_')) return 'registrations';
  if (t.startsWith('survey_')) return 'surveys';
  if (t.startsWith('quiz_')) return 'quizzes';
  if (t.startsWith('list_')) return 'lists';
  if (t.startsWith('widget_')) return 'widgets';
  if (t.startsWith('kanban_')) return 'kanban';
  if (t.startsWith('event_')) return 'events';
  if (t.startsWith('project_')) return 'projects';
  if (t.startsWith('knowledge_')) return 'knowledge';
  if (t.startsWith('user_')) return 'users';
  if (t.startsWith('effects_') || t.startsWith('maintenance_') || t.startsWith('backup_')) return 'admin';
  return 'other';
}

function buildActivityWhere(q: any): { sql: string; params: any[] } {
  const conds: string[] = ['1=1'];
  const params: any[] = [];

  if (q.userId && q.userId !== 'all') {
    conds.push('a.userId = ?');
    params.push(String(q.userId));
  }
  if (q.type && q.type !== 'all') {
    conds.push('a.type = ?');
    params.push(String(q.type));
  }
  if (q.module && q.module !== 'all') {
    const mod = String(q.module);
    // Support legacy rows where module is NULL by mapping known prefixes
    if (mod === 'auth') {
      conds.push("(a.module = 'auth' OR (a.module IS NULL AND a.type IN ('user_login', 'user_logout')))");
    } else if (mod === 'materials') {
      conds.push("(a.module = 'materials' OR (a.module IS NULL AND (a.type LIKE 'material_%' OR a.type LIKE 'file_%')))");
    } else if (mod === 'content') {
      conds.push("(a.module = 'content' OR (a.module IS NULL AND a.type LIKE 'post_%'))");
    } else if (mod === 'registrations') {
      conds.push("(a.module = 'registrations' OR (a.module IS NULL AND (a.type LIKE 'registration_%' OR a.type LIKE 'submission_%')))");
    } else if (mod === 'users') {
      conds.push("(a.module = 'users' OR (a.module IS NULL AND a.type LIKE 'user_%' AND a.type NOT IN ('user_login', 'user_logout')))");
    } else if (mod === 'admin') {
      conds.push("(a.module = 'admin' OR (a.module IS NULL AND (a.type LIKE 'effects_%' OR a.type LIKE 'maintenance_%' OR a.type LIKE 'backup_%')))");
    } else {
      conds.push('a.module = ?');
      params.push(mod);
    }
  }
  if (q.search && String(q.search).trim()) {
    const like = `%${String(q.search).trim()}%`;
    conds.push('(a.description LIKE ? OR a.actorName LIKE ? OR u.fullName LIKE ? OR u.username LIKE ? OR a.ip LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (q.from) {
    const start = dayStartUtc(String(q.from));
    if (start) {
      conds.push('a.createdAt >= ?');
      params.push(start);
    }
  }
  if (q.to) {
    const end = nextDayStartUtc(String(q.to));
    if (end) {
      conds.push('a.createdAt < ?');
      params.push(end);
    }
  }

  return { sql: conds.join(' AND '), params };
}

function buildDateBounds(q: any): { fromUtc: string | null; toUtc: string | null } {
  const fromUtc = q.from ? dayStartUtc(String(q.from)) : null;
  const toUtc = q.to ? nextDayStartUtc(String(q.to)) : null;
  return { fromUtc, toUtc };
}

const MODULE_RU: Record<string, string> = {
  auth: 'Вход / выход',
  materials: 'Файлы',
  registrations: 'Регистрации',
  content: 'Контент-план',
  surveys: 'Опросы',
  quizzes: 'Квизы',
  kanban: 'Задачи',
  events: 'Мероприятия',
  projects: 'Проекты',
  knowledge: 'База знаний',
  lists: 'Списки',
  widgets: 'Виджеты',
  users: 'Пользователи',
  admin: 'Управление NEXUS',
  ideas: 'Идеи',
  partners: 'Партнёры',
  brand: 'Банк промо',
  inventory: 'Оборудование',
  vacations: 'Отпуска',
  tools: 'Инструменты',
  chat: 'Чат',
  links: 'Ссылки',
  collage: 'Коллаж',
  other: 'Другое',
};

const ACTION_RU: Record<string, string> = {
  user_login: 'Вход в систему',
  user_logout: 'Выход из системы',
  user_created: 'Создание пользователя',
  user_updated: 'Обновление пользователя',
  user_deleted: 'Удаление пользователя',
  file_uploaded: 'Загрузка файла',
  file_updated: 'Обновление файла',
  file_deleted: 'Удаление файла',
  post_created: 'Создание поста',
  post_updated: 'Обновление поста',
  post_published: 'Публикация поста',
  post_deleted: 'Удаление поста',
  registration_created: 'Создание регистрации',
  registration_updated: 'Обновление регистрации',
  registration_deleted: 'Удаление регистрации',
  registration_duplicated: 'Дублирование регистрации',
  submission_created: 'Добавление заявки',
  submission_updated: 'Обновление заявки',
  submission_cancelled: 'Отмена заявки',
  submission_deleted: 'Удаление заявки',
  submission_attended: 'Отметка посещения',
  survey_created: 'Создание опроса',
  survey_updated: 'Обновление опроса',
  survey_deleted: 'Удаление опроса',
  survey_duplicated: 'Дублирование опроса',
  quiz_created: 'Создание квиза',
  quiz_updated: 'Обновление квиза',
  quiz_deleted: 'Удаление квиза',
  list_created: 'Создание списка',
  list_updated: 'Обновление списка',
  list_deleted: 'Удаление списка',
  widget_created: 'Создание виджета',
  widget_updated: 'Обновление виджета',
  widget_deleted: 'Удаление виджета',
  kanban_created: 'Создание задачи',
  kanban_updated: 'Обновление задачи',
  kanban_deleted: 'Удаление задачи',
  event_created: 'Создание мероприятия',
  event_updated: 'Обновление мероприятия',
  event_deleted: 'Удаление мероприятия',
  project_created: 'Создание проекта',
  project_updated: 'Обновление проекта',
  project_deleted: 'Удаление проекта',
  knowledge_created: 'Создание статьи',
  knowledge_updated: 'Обновление статьи',
  knowledge_deleted: 'Удаление статьи',
  effects_updated: 'Обновление эффектов сайта',
  maintenance_updated: 'Изменение техработ',
  backup_created: 'Создание бэкапа БД',
  session_revoked: 'Завершение сессии',
  user_sessions_revoked: 'Завершение всех сессий пользователя',
  all_sessions_revoked: 'Массовый сброс сессий',
  sessions_cleaned: 'Очистка истории сессий',
};

/** GET /api/dashboard/activity — super_admin only */
export const getActivityLog = (req: AuthRequest, res: Response) => {
  try {
    const where = buildActivityWhere(req.query);
    const limit = Math.min(Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50), 200);
    const offset = Math.max(0, parseInt(String(req.query.offset || '0'), 10) || 0);

    const totalRow = get<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM activities a
       LEFT JOIN users u ON a.userId = u.id
       WHERE ${where.sql}`,
      where.params,
    );
    const total = totalRow?.count || 0;

    const rows = query<any>(
      `SELECT a.id, a.type, a.description, a.userId, a.module, a.actorName, a.ip, a.createdAt,
              COALESCE(a.actorName, u.fullName, u.username, 'Удалённый пользователь') as userName,
              u.username as username,
              u.avatar as avatar,
              u.role as role,
              u.position as position
       FROM activities a
       LEFT JOIN users u ON a.userId = u.id
       WHERE ${where.sql}
       ORDER BY a.createdAt DESC, a.rowid DESC
       LIMIT ? OFFSET ?`,
      [...where.params, limit, offset],
    );

    const items = rows.map((r) => ({
      ...r,
      module: inferModule(r.type, r.module),
      ip: r.ip || '',
    }));

    // Date bounds shared by KPI stats and per-user breakdown
    const { fromUtc, toUtc } = buildDateBounds(req.query);

    // KPI stats (respects selected user and date range)
    const statConds: string[] = ['1=1'];
    const statParams: any[] = [];
    if (req.query.userId && req.query.userId !== 'all') {
      statConds.push('userId = ?');
      statParams.push(String(req.query.userId));
    }
    if (fromUtc) {
      statConds.push('createdAt >= ?');
      statParams.push(fromUtc);
    }
    if (toUtc) {
      statConds.push('createdAt < ?');
      statParams.push(toUtc);
    }

    const summaryRow = get<any>(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN type = 'user_login' THEN 1 ELSE 0 END) as logins,
         SUM(CASE WHEN type = 'user_logout' THEN 1 ELSE 0 END) as logouts,
         SUM(CASE WHEN type IN ('file_uploaded', 'material_uploaded', 'file_deleted', 'material_deleted') THEN 1 ELSE 0 END) as uploads,
         SUM(CASE WHEN module = 'registrations' OR type LIKE 'registration_%' OR type LIKE 'submission_%' THEN 1 ELSE 0 END) as registrations,
         SUM(CASE WHEN module = 'content' OR type LIKE 'post_%' THEN 1 ELSE 0 END) as posts
       FROM activities WHERE ${statConds.join(' AND ')}`,
      statParams,
    );

    // Per-user breakdown (all team members, respecting optional date range)
    const users = query<any>(
      `SELECT id, username, fullName, avatar, role, position, lastSeen FROM users ORDER BY fullName ASC`,
    );
    const aggConds: string[] = ['1=1'];
    const aggParams: any[] = [];
    if (fromUtc) {
      aggConds.push('createdAt >= ?');
      aggParams.push(fromUtc);
    }
    if (toUtc) {
      aggConds.push('createdAt < ?');
      aggParams.push(toUtc);
    }
    const aggRows = query<any>(
      `SELECT
         userId,
         COUNT(*) as totalCount,
         SUM(CASE WHEN type = 'user_login' THEN 1 ELSE 0 END) as loginCount,
         SUM(CASE WHEN type = 'user_logout' THEN 1 ELSE 0 END) as logoutCount,
         SUM(CASE WHEN type IN ('file_uploaded', 'material_uploaded') THEN 1 ELSE 0 END) as uploadCount,
         SUM(CASE WHEN module = 'registrations' OR type LIKE 'registration_%' OR type LIKE 'submission_%' THEN 1 ELSE 0 END) as regCount,
         SUM(CASE WHEN module = 'content' OR type LIKE 'post_%' THEN 1 ELSE 0 END) as postCount,
         MAX(createdAt) as lastActionAt
       FROM activities
       WHERE ${aggConds.join(' AND ')}
       GROUP BY userId`,
      aggParams,
    );
    const aggMap = new Map<string, any>();
    for (const r of aggRows) aggMap.set(r.userId, r);

    const now = Date.now();
    const ONLINE_MS = 5 * 60 * 1000;
    const byUser = users
      .map((u) => {
        const a = aggMap.get(u.id) || {};
        let isOnline = false;
        if (u.lastSeen) {
          const ts = new Date(`${String(u.lastSeen).replace(' ', 'T')}Z`).getTime();
          if (isFinite(ts) && now - ts <= ONLINE_MS) isOnline = true;
        }
        return {
          userId: u.id,
          fullName: u.fullName || u.username,
          username: u.username,
          avatar: u.avatar || '',
          role: u.role || '',
          position: u.position || '',
          lastSeen: u.lastSeen || null,
          online: isOnline,
          totalCount: Number(a.totalCount || 0),
          loginCount: Number(a.loginCount || 0),
          logoutCount: Number(a.logoutCount || 0),
          uploadCount: Number(a.uploadCount || 0),
          regCount: Number(a.regCount || 0),
          postCount: Number(a.postCount || 0),
          lastActionAt: a.lastActionAt || null,
        };
      })
      .sort((a, b) => {
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.fullName.localeCompare(b.fullName, 'ru');
      });

    const typeRows = query<{ type: string }>('SELECT DISTINCT type FROM activities ORDER BY type ASC');

    res.json({
      success: true,
      data: {
        items,
        total,
        limit,
        offset,
        stats: {
          total: Number(summaryRow?.total || 0),
          logins: Number(summaryRow?.logins || 0),
          logouts: Number(summaryRow?.logouts || 0),
          uploads: Number(summaryRow?.uploads || 0),
          registrations: Number(summaryRow?.registrations || 0),
          posts: Number(summaryRow?.posts || 0),
          totalUsers: byUser.length,
        },
        byUser,
        availableTypes: typeRows.map((r) => r.type),
        timezone: REPORT_TZ,
      },
    });
  } catch (error) {
    console.error('GetActivityLog error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** GET /api/dashboard/activity/export — super_admin CSV export (UTF-8 BOM + `;`) */
export const exportActivityCsv = (req: AuthRequest, res: Response) => {
  try {
    const where = buildActivityWhere(req.query);
    const rows = query<any>(
      `SELECT a.createdAt, COALESCE(a.actorName, u.fullName, u.username, 'Удалённый пользователь') as userName,
              u.username, a.type, a.module, a.description, a.ip
       FROM activities a
       LEFT JOIN users u ON a.userId = u.id
       WHERE ${where.sql}
       ORDER BY a.createdAt DESC, a.rowid DESC
       LIMIT 5000`,
      where.params,
    );

    const tzFmt = (sqlite: string) => {
      if (!sqlite) return '';
      const iso = /[TzZ]/.test(sqlite) ? sqlite : sqlite.replace(' ', 'T') + 'Z';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return sqlite;
      return d.toLocaleString('ru-RU', { timeZone: REPORT_TZ });
    };

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Дата и время (Красноярск)', 'Пользователь', 'Логин', 'Модуль', 'Тип действия', 'Код действия', 'Описание', 'IP'];
    const lines = [
      header.map(esc).join(';'),
      ...rows.map((r) => {
        const mod = inferModule(r.type, r.module);
        return [
          tzFmt(r.createdAt),
          r.userName || '',
          r.username || '',
          MODULE_RU[mod] || mod,
          ACTION_RU[r.type] || r.type || '',
          r.type || '',
          r.description || '',
          r.ip || '',
        ]
          .map(esc)
          .join(';');
      }),
    ];

    const csv = '\uFEFF' + lines.join('\r\n');
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nexus-activity-${stamp}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error('ExportActivityCsv error:', error);
    res.status(500).json({ success: false, error: 'Ошибка экспорта' });
  }
};
