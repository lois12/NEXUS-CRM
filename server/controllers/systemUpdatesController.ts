import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { get, query, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { logActivity } from '../utils/activityLogger';

export type SystemUpdateCategory = 'feature' | 'bug' | 'optimization';

export interface SystemUpdateRow {
  id: string;
  category: SystemUpdateCategory;
  content: string;
  updateDate: string;
  createdBy: string | null;
  createdByName: string;
  isPinned: number;
  createdAt: string;
  updatedAt: string;
}

const VALID_CATEGORIES: SystemUpdateCategory[] = ['feature', 'bug', 'optimization'];

const CATEGORY_ALIASES: Record<string, SystemUpdateCategory> = {
  feature: 'feature',
  'фича': 'feature',
  features: 'feature',
  bug: 'bug',
  'баг': 'bug',
  bugs: 'bug',
  fix: 'bug',
  optimization: 'optimization',
  'оптимизация': 'optimization',
  perf: 'optimization',
};

const CATEGORY_LABELS_RU: Record<SystemUpdateCategory, string> = {
  feature: 'Фича',
  bug: 'Баг',
  optimization: 'Оптимизация',
};

const MAX_CONTENT_LENGTH = 2000;

function normalizeCategory(raw: unknown): SystemUpdateCategory | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return CATEGORY_ALIASES[key] || null;
}

function formatRow(row: SystemUpdateRow) {
  return {
    id: row.id,
    category: (VALID_CATEGORIES.includes(row.category) ? row.category : 'feature') as SystemUpdateCategory,
    content: row.content,
    updateDate: row.updateDate,
    createdBy: row.createdBy || null,
    createdByName: row.createdByName || '',
    isPinned: Boolean(row.isPinned),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function computeCounts() {
  const rows = query<{ category: string; cnt: number }>(
    'SELECT category, COUNT(*) as cnt FROM system_updates GROUP BY category',
  );
  const counts = { total: 0, feature: 0, bug: 0, optimization: 0 };
  for (const r of rows) {
    const c = Number(r.cnt) || 0;
    counts.total += c;
    if (r.category === 'feature') counts.feature = c;
    else if (r.category === 'bug') counts.bug = c;
    else if (r.category === 'optimization') counts.optimization = c;
  }
  return counts;
}

function resolveAuthorDisplayName(req: AuthRequest): string {
  const uid = req.user?.id;
  if (uid) {
    const u = get<{ fullName?: string; username?: string }>('SELECT fullName, username FROM users WHERE id = ?', [uid]);
    if (u?.fullName) return u.fullName;
    if (u?.username) return u.username;
  }
  return req.user?.username || '';
}

function parseOptionalDate(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  // Date-only string YYYY-MM-DD → keep local midday UTC so date never shifts across TZs
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T12:00:00.000Z`);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** GET /api/system-updates — authenticated users can read changelog for Dashboard */
export function listSystemUpdates(req: AuthRequest, res: Response) {
  const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : 'all';
  const limitRaw = Number(req.query.limit);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : 100;

  let rows: SystemUpdateRow[];
  if (rawCategory && rawCategory !== 'all') {
    const cat = normalizeCategory(rawCategory);
    if (!cat) {
      throw new HttpError(400, `Некорректная тема. Допустимо: ${VALID_CATEGORIES.join(', ')}`);
    }
    rows = query<SystemUpdateRow>(
      `SELECT * FROM system_updates
       WHERE category = ?
       ORDER BY isPinned DESC, datetime(updateDate) DESC, datetime(createdAt) DESC
       LIMIT ?`,
      [cat, limit],
    );
  } else {
    rows = query<SystemUpdateRow>(
      `SELECT * FROM system_updates
       ORDER BY isPinned DESC, datetime(updateDate) DESC, datetime(createdAt) DESC
       LIMIT ?`,
      [limit],
    );
  }

  res.json({
    success: true,
    data: {
      updates: rows.map(formatRow),
      counts: computeCounts(),
    },
  });
}

/** POST /api/system-updates — super_admin creates update (date set automatically) */
export function createSystemUpdate(req: AuthRequest, res: Response) {
  const body = (req.body || {}) as { category?: unknown; content?: unknown; isPinned?: unknown };

  const category = normalizeCategory(body.category);
  if (!category) {
    throw new HttpError(400, 'Выберите тему обновления: Фича, Баг или Оптимизация');
  }

  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    throw new HttpError(400, 'Опишите, что было сделано');
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new HttpError(400, `Текст слишком длинный (максимум ${MAX_CONTENT_LENGTH} символов)`);
  }

  const isPinned = body.isPinned === true || body.isPinned === 1 ? 1 : 0;
  const id = uuidv4();
  const nowIso = new Date().toISOString();
  const createdBy = req.user?.id || null;
  const createdByName = resolveAuthorDisplayName(req);

  run(
    `INSERT INTO system_updates (id, category, content, updateDate, createdBy, createdByName, isPinned, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, category, content, nowIso, createdBy, createdByName, isPinned, nowIso, nowIso],
  );

  const created = get<SystemUpdateRow>('SELECT * FROM system_updates WHERE id = ?', [id]);
  const formatted = formatRow(created!);

  const shortPreview = content.length > 80 ? `${content.slice(0, 80)}…` : content;
  logActivity({
    req,
    type: 'system_update_created',
    module: 'admin',
    description: `Добавлено обновление [${CATEGORY_LABELS_RU[category]}]: ${shortPreview}`,
  });

  const io = req.app.get('io');
  if (io) {
    io.emit('system-updates:changed', { action: 'created', update: formatted });
  }

  res.status(201).json({
    success: true,
    data: {
      update: formatted,
      counts: computeCounts(),
    },
  });
}

/** PUT /api/system-updates/:id — super_admin edits existing update */
export function updateSystemUpdate(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const existing = get<SystemUpdateRow>('SELECT * FROM system_updates WHERE id = ?', [id]);
  if (!existing) {
    throw new HttpError(404, 'Запись обновления не найдена');
  }

  const body = (req.body || {}) as {
    category?: unknown;
    content?: unknown;
    isPinned?: unknown;
    updateDate?: unknown;
  };

  let nextCategory: SystemUpdateCategory = existing.category;
  if (body.category !== undefined) {
    const parsed = normalizeCategory(body.category);
    if (!parsed) {
      throw new HttpError(400, 'Некорректная тема. Допустимо: Фича, Баг или Оптимизация');
    }
    nextCategory = parsed;
  }

  let nextContent = existing.content;
  if (body.content !== undefined) {
    if (typeof body.content !== 'string' || !body.content.trim()) {
      throw new HttpError(400, 'Текст обновления не может быть пустым');
    }
    nextContent = body.content.trim();
    if (nextContent.length > MAX_CONTENT_LENGTH) {
      throw new HttpError(400, `Текст слишком длинный (максимум ${MAX_CONTENT_LENGTH} символов)`);
    }
  }

  let nextPinned = existing.isPinned ? 1 : 0;
  if (body.isPinned !== undefined) {
    nextPinned = body.isPinned === true || body.isPinned === 1 ? 1 : 0;
  }

  let nextDate = existing.updateDate;
  if (body.updateDate !== undefined) {
    const parsedDate = parseOptionalDate(body.updateDate);
    if (!parsedDate) {
      throw new HttpError(400, 'Некорректный формат даты');
    }
    nextDate = parsedDate;
  }

  const nowIso = new Date().toISOString();
  run(
    `UPDATE system_updates
     SET category = ?, content = ?, isPinned = ?, updateDate = ?, updatedAt = ?
     WHERE id = ?`,
    [nextCategory, nextContent, nextPinned, nextDate, nowIso, id],
  );

  const updated = get<SystemUpdateRow>('SELECT * FROM system_updates WHERE id = ?', [id]);
  const formatted = formatRow(updated!);

  const shortPreview = nextContent.length > 80 ? `${nextContent.slice(0, 80)}…` : nextContent;
  logActivity({
    req,
    type: 'system_update_updated',
    module: 'admin',
    description: `Изменено обновление [${CATEGORY_LABELS_RU[nextCategory]}]: ${shortPreview}`,
  });

  const io = req.app.get('io');
  if (io) {
    io.emit('system-updates:changed', { action: 'updated', update: formatted });
  }

  res.json({
    success: true,
    data: {
      update: formatted,
      counts: computeCounts(),
    },
  });
}

/** DELETE /api/system-updates/:id — super_admin deletes update */
export function deleteSystemUpdate(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const existing = get<SystemUpdateRow>('SELECT * FROM system_updates WHERE id = ?', [id]);
  if (!existing) {
    throw new HttpError(404, 'Запись обновления не найдена');
  }

  run('DELETE FROM system_updates WHERE id = ?', [id]);

  const catLabel = CATEGORY_LABELS_RU[existing.category] || existing.category;
  const shortPreview = existing.content.length > 80 ? `${existing.content.slice(0, 80)}…` : existing.content;
  logActivity({
    req,
    type: 'system_update_deleted',
    module: 'admin',
    description: `Удалено обновление [${catLabel}]: ${shortPreview}`,
  });

  const io = req.app.get('io');
  if (io) {
    io.emit('system-updates:changed', { action: 'deleted', id });
  }

  res.json({
    success: true,
    data: {
      id,
      counts: computeCounts(),
    },
  });
}
