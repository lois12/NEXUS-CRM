import { Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { get, run } from '../db/database';
import { broadcastAdminActivity } from './adminLive';

export interface LogActivityParams {
  userId?: string | null;
  actorName?: string | null;
  type: string;
  module: string;
  description: string;
  ip?: string | null;
  req?: any;
}

function extractIp(req: any): string {
  if (!req) return '';
  const raw =
    (typeof req.ip === 'string' && req.ip) ||
    (typeof req.headers?.['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '') ||
    req.socket?.remoteAddress ||
    '';
  return String(raw).replace(/^::ffff:/, '').slice(0, 64);
}

/**
 * Safely records a user activity row in `activities`.
 * Never throws and never breaks the main API response.
 */
export function logActivity(params: LogActivityParams): void {
  try {
    const req = params.req;
    const userId = params.userId || req?.user?.id;
    if (!userId) return;

    // Mark request so the auto-log fallback middleware won't double-record
    if (req && typeof req === 'object') {
      req._activityLogged = true;
    }

    const userRow = get('SELECT id, fullName, username, avatar, role, position FROM users WHERE id = ?', [userId]);
    if (!userRow) return;

    const actorName = (params.actorName || userRow.fullName || userRow.username || '').slice(0, 120);
    const ip = (params.ip ?? extractIp(req)).slice(0, 64);
    const description = String(params.description || '').trim().slice(0, 400);
    if (!description) return;

    const id = uuidv4();
    const mod = params.module || 'other';
    run(
      `INSERT INTO activities (id, type, description, userId, module, actorName, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, params.type, description, userId, mod, actorName, ip || null],
      true,
    );

    broadcastAdminActivity({
      id,
      type: params.type,
      module: mod,
      description,
      userId,
      actorName,
      userName: actorName,
      username: userRow.username || '',
      avatar: userRow.avatar || null,
      role: userRow.role || null,
      position: userRow.position || null,
      ip: ip || '',
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('logActivity error:', err);
  }
}

// ── Automatic fallback logger for any authenticated write endpoint ──

const ROUTE_MODULE_MAP: Record<string, { module: string; label: string }> = {
  auth: { module: 'auth', label: 'Авторизация' },
  users: { module: 'users', label: 'Пользователи' },
  content: { module: 'content', label: 'Контент-план' },
  materials: { module: 'materials', label: 'Материалы' },
  registrations: { module: 'registrations', label: 'Регистрации' },
  reg: { module: 'registrations', label: 'Регистрации' },
  control: { module: 'registrations', label: 'NEXUS CONTROL' },
  surveys: { module: 'surveys', label: 'Опросы' },
  quizzes: { module: 'quizzes', label: 'Квизы' },
  lists: { module: 'lists', label: 'Списки' },
  widgets: { module: 'widgets', label: 'Виджеты' },
  kanban: { module: 'kanban', label: 'Задачи' },
  events: { module: 'events', label: 'Мероприятия' },
  projects: { module: 'projects', label: 'Проекты' },
  knowledge: { module: 'knowledge', label: 'База знаний' },
  ideas: { module: 'ideas', label: 'Идеи' },
  partners: { module: 'partners', label: 'Партнёры' },
  brand: { module: 'brand', label: 'Банк промо' },
  inventory: { module: 'inventory', label: 'Оборудование' },
  vacations: { module: 'vacations', label: 'Отпуска' },
  dashboard: { module: 'admin', label: 'Управление NEXUS' },
  'system-updates': { module: 'admin', label: 'Обновления системы' },
  sessions: { module: 'admin', label: 'Активные сессии' },
  roles: { module: 'admin', label: 'Права ролей' },
  ny2027: { module: 'admin', label: 'Активности на visit-norilsk' },
  links: { module: 'links', label: 'Сокращатель ссылок' },
  collage: { module: 'collage', label: 'Фотоколлаж' },
  converter: { module: 'tools', label: 'Конвертер документов' },
  'generate-image': { module: 'tools', label: 'Генератор изображений' },
  'ai-chat': { module: 'tools', label: 'AI Чат' },
  feedback: { module: 'other', label: 'Обратная связь' },
  chat: { module: 'chat', label: 'Чат' },
};

const SKIP_AUTO_PATTERNS = [
  /\/api\/chat\/.*\/read\b/i,
  /\/api\/chat\/.*\/unread\b/i,
  /\/api\/notifications\/.*\/read\b/i,
  /\/api\/auth\/me\b/i,
  /\/api\/search\b/i,
  /\/api\/push\//i,
  /\/api\/qr-auth\/(generate|scan)/i,
  /\/api\/dashboard\/activity\b/i,
  /\/api\/dashboard\/effects\b/i,
  /\/api\/dashboard\/maintenance\b/i,
  /\/api\/dashboard\/backups\b/i,
];

function describeWriteAction(method: string, apiPath: string): { module: string; type: string; description: string } {
  const clean = apiPath.split('?')[0].replace(/^\/api\/?/, '');
  const segs = clean.split('/').filter(Boolean);
  const root = segs[0] || 'other';
  const mapped = ROUTE_MODULE_MAP[root] || { module: 'other', label: root };

  const verb =
    method === 'POST'
      ? segs.includes('upload') || segs.includes('image') || segs.includes('media') || segs.includes('avatar')
        ? 'Загрузка'
        : 'Создание / действие'
      : method === 'DELETE'
        ? 'Удаление'
        : 'Обновление';

  const sub = segs.length > 1 ? ` (${segs.slice(1).filter((s) => !/^[0-9a-f-]{16,}$/i.test(s)).join('/')})` : '';
  return {
    module: mapped.module,
    type: `${mapped.module}_${method.toLowerCase()}`,
    description: `${verb} · ${mapped.label}${sub}`,
  };
}

/**
 * Mounts a response-finish middleware on `/api` that automatically logs any
 * successful authenticated write request (POST/PUT/PATCH/DELETE) if the controller
 * hasn't already written a detailed custom activity row.
 */
export function activityAutoLogMiddleware(req: any, res: Response, next: NextFunction): void {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const path = req.originalUrl || req.url || '';
  if (SKIP_AUTO_PATTERNS.some((re) => re.test(path))) {
    next();
    return;
  }

  res.on('finish', () => {
    try {
      if ((req as any)._activityLogged) return;
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      if (!req.user?.id) return;

      const info = describeWriteAction(method, path);
      logActivity({
        req,
        userId: req.user.id,
        type: info.type,
        module: info.module,
        description: info.description,
      });
    } catch { /* never break response */ }
  });

  next();
}
