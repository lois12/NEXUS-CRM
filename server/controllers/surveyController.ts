import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { updateById } from '../db/sqlBuilder';
import { HttpError } from '../middleware/errorHandler';
import { maskTextPII } from '../utils/privacy';
import { logActivity } from '../utils/activityLogger';

// ── Admin CRUD ────────────────────────────────────────────────

function slugify(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40);
  return base || `s-${Date.now().toString(36)}`;
}

/** normalize custom public path (admin-controlled) */
function normalizePublicPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().toLowerCase();
  // allow pasting full URL or /opros/foo → foo
  s = s.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/(opros|survey)\//i, '').replace(/^\//, '');
  s = s.replace(/[^a-z0-9а-яё_-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48);
  return s || null;
}

/** SQLite datetime('now') is UTC without Z — render in Norilsk time (Krasnoyarsk) */
const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Krasnoyarsk';

function isSafeRedirectUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (/^https?:\/\//i.test(s)) return true;
  if (s.startsWith('/') && !s.startsWith('//')) return true;
  return false;
}

function toReportDayKey(raw: string | null | undefined, tz = REPORT_TZ): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  const hasTz = /[Zz]|[+-]\d{2}:?\d{2}$/.test(s);
  const iso = hasTz ? s : (s.includes('T') ? `${s}Z` : `${s.replace(' ', 'T')}Z`);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return d.toLocaleDateString('en-CA', { timeZone: tz });
}

function fmtRu(sqlite?: string | null): string {
  if (!sqlite) return '—';
  const iso = /[TzZ]/.test(String(sqlite)) ? String(sqlite) : String(sqlite).replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(sqlite);
  return d.toLocaleString('ru-RU', {
    timeZone: REPORT_TZ,
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function toIsoUtc(sqlite?: string | null): string | null {
  if (!sqlite) return null;
  const iso = /[TzZ]/.test(String(sqlite)) ? String(sqlite) : String(sqlite).replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

const DEFAULT_THANKS = 'Спасибо что уделили время и проши опрос, Ваше мнение важно для нас';
const DEFAULT_THANKS_URL = 'https://visit-norilsk.ru';

function safeJson(s: any): any[] {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function withQuestions(id: string) {
  return query(
    'SELECT * FROM survey_questions WHERE surveyId = ? ORDER BY position ASC, createdAt ASC',
    [id],
  ).map((q: any) => ({ ...q, options: safeJson(q.options) }));
}

export type SurveyStatus = 'draft' | 'scheduled' | 'published' | 'completed';
const STATUSES: SurveyStatus[] = ['draft', 'scheduled', 'published', 'completed'];

function normalizeStatus(raw: any, isPublic?: any): SurveyStatus {
  const s = String(raw || '').toLowerCase();
  if (s === 'scheduled' || s === 'published' || s === 'completed') return s;
  return isPublic ? 'published' : 'draft';
}

function parseTimestamp(raw: unknown): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Compute effective survey status considering scheduled dates (opensAt / closesAt):
 * - completed stays completed
 * - closesAt in the past -> completed (archive)
 * - opensAt in the future -> scheduled (planned, regardless of draft/published)
 * - scheduled with opensAt already passed -> published (auto-activates at start time!)
 * - scheduled without opensAt -> scheduled
 * - published -> published
 * - otherwise -> draft
 */
export function computeEffectiveStatus(row: any, nowMs = Date.now()): SurveyStatus {
  const rawStatus = normalizeStatus(row?.status, row?.isPublic);
  if (rawStatus === 'completed') return 'completed';

  const opensTs = parseTimestamp(row?.opensAt);
  const closesTs = parseTimestamp(row?.closesAt);

  if (closesTs !== null && nowMs > closesTs) return 'completed';
  if (opensTs !== null && nowMs < opensTs) return 'scheduled';
  if (rawStatus === 'scheduled' && opensTs !== null && nowMs >= opensTs) return 'published';
  return rawStatus;
}

function ensureUniqueSlug(baseName: string, excludeId?: string): string {
  let slug = slugify(baseName);
  for (let i = 0; i < 6 && get('SELECT 1 FROM surveys WHERE publicSlug = ? AND id != ?', [slug, excludeId || '']); i++) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
  }
  return slug;
}

function publicShape(row: any) {
  const status = computeEffectiveStatus(row);
  return {
    ...row,
    status,
    isAnonymous: !!row.isAnonymous,
    isPublic: status === 'published',
    thanksText: row.thanksText || DEFAULT_THANKS,
    thanksRedirectUrl: row.thanksRedirectUrl || DEFAULT_THANKS_URL,
    opensAt: toIsoUtc(row.opensAt),
    closesAt: toIsoUtc(row.closesAt),
    closedAt: toIsoUtc(row.closedAt),
    createdAt: toIsoUtc(row.createdAt),
    updatedAt: toIsoUtc(row.updatedAt),
  };
}

function countResponses(id: string): number {
  return get('SELECT COUNT(*) as c FROM survey_responses WHERE surveyId = ?', [id])?.c || 0;
}

export const getSurveys = (req: AuthRequest, res: Response) => {
  try {
    const rows = query(`
      SELECT s.*, u.fullName as creatorName,
        (SELECT COUNT(*) FROM survey_responses r WHERE r.surveyId = s.id) as responseCount,
        (SELECT COUNT(*) FROM survey_questions q WHERE q.surveyId = s.id) as questionCount
      FROM surveys s
      LEFT JOIN users u ON s.createdBy = u.id
      ORDER BY datetime(s.updatedAt) DESC
    `);
    res.json({ success: true, data: rows.map(publicShape) });
  } catch (error) {
    console.error('GetSurveys error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const getSurveyById = (req: AuthRequest, res: Response) => {
  try {
    const row = get('SELECT * FROM surveys WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    res.json({
      success: true,
      data: {
        ...publicShape(row),
        questions: withQuestions(row.id),
        responseCount: countResponses(row.id),
      },
    });
  } catch (error) {
    console.error('GetSurvey error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const createSurvey = (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      description = '',
      isAnonymous = false,
      imageUrl = '',
      thanksText = DEFAULT_THANKS,
      thanksRedirectUrl = DEFAULT_THANKS_URL,
    } = req.body || {};
    if (!name || !String(name).trim()) throw new HttpError(400, 'Название обязательно');
    if (typeof thanksRedirectUrl === 'string' && thanksRedirectUrl.trim() && !isSafeRedirectUrl(thanksRedirectUrl)) {
      throw new HttpError(400, 'Ссылка перенаправления должна начинаться с http://, https:// или /');
    }
    const id = uuidv4();
    run(
      `INSERT INTO surveys (id, name, description, imageUrl, isAnonymous, publicSlug, isPublic, createdBy, thanksText, thanksRedirectUrl, status)
       VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?, ?, 'draft')`,
      [
        id, String(name).trim(), description, imageUrl, isAnonymous ? 1 : 0, req.user!.id,
        String(thanksText || DEFAULT_THANKS), String(thanksRedirectUrl || DEFAULT_THANKS_URL),
      ],
    );
    const row = get('SELECT * FROM surveys WHERE id = ?', [id]);
    logActivity({
      req,
      type: 'survey_created',
      module: 'surveys',
      description: `Создан опрос «${String(name).trim()}»`,
    });
    res.status(201).json({ success: true, data: { ...publicShape(row), questions: [], responseCount: 0 } });
  } catch (error: any) {
    console.error('CreateSurvey error:', error);
    res.status(error instanceof HttpError ? error.status : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

export const updateSurvey = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const cur = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const {
      name, description, isAnonymous, imageUrl, thanksText, thanksRedirectUrl,
      publicSlug, opensAt, closesAt, status: reqStatus,
    } = req.body || {};
    if (typeof thanksRedirectUrl === 'string' && thanksRedirectUrl.trim() && !isSafeRedirectUrl(thanksRedirectUrl)) {
      throw new HttpError(400, 'Ссылка перенаправления должна начинаться с http://, https:// или /');
    }
    run(
      `UPDATE surveys SET
         name = COALESCE(?, name),
         description = COALESCE(?, description),
         imageUrl = COALESCE(?, imageUrl),
         isAnonymous = COALESCE(?, isAnonymous),
         thanksText = COALESCE(?, thanksText),
         thanksRedirectUrl = COALESCE(?, thanksRedirectUrl),
         updatedAt = datetime('now')
       WHERE id = ?`,
      [
        typeof name === 'string' && name.trim() ? name.trim() : null,
        typeof description === 'string' ? description : null,
        typeof imageUrl === 'string' ? imageUrl : null,
        typeof isAnonymous === 'boolean' ? (isAnonymous ? 1 : 0) : null,
        typeof thanksText === 'string' ? thanksText : null,
        typeof thanksRedirectUrl === 'string' ? thanksRedirectUrl : null,
        id,
      ],
    );
    // custom public path — admin sets /opros/<slug>
    const wantSlug = normalizePublicPath(publicSlug);
    if (wantSlug !== null) {
      const taken = get('SELECT id FROM surveys WHERE publicSlug = ? AND id != ?', [wantSlug, id]);
      if (taken) throw new HttpError(400, 'Такой адрес уже занят другим опросом');
      run('UPDATE surveys SET publicSlug = ? WHERE id = ?', [wantSlug, id]);
    }
    // время старта/окончания: '' или null → очистить, ISO → записать, undefined → не трогать
    const dtVal = (v: unknown): string | null | undefined => {
      if (v === undefined) return undefined;
      if (v === null || v === '') return null;
      const d = new Date(String(v));
      return isNaN(d.getTime()) ? undefined : d.toISOString();
    };
    const opensVal = dtVal(opensAt);
    if (opensVal !== undefined) run('UPDATE surveys SET opensAt = ? WHERE id = ?', [opensVal, id]);
    const closesVal = dtVal(closesAt);
    if (closesVal !== undefined) run('UPDATE surveys SET closesAt = ? WHERE id = ?', [closesVal, id]);

    // Auto-sync status with scheduled dates (opensAt / closesAt)
    const fresh = get('SELECT * FROM surveys WHERE id = ?', [id]);
    const nowMs = Date.now();
    const explicitStatus: SurveyStatus | null = typeof reqStatus === 'string' && STATUSES.includes(reqStatus as SurveyStatus)
      ? (reqStatus as SurveyStatus)
      : null;
    const nextStatus: SurveyStatus = explicitStatus ?? normalizeStatus(fresh.status, fresh.isPublic);
    let finalOpens: string | null = fresh.opensAt || null;
    const finalCloses = fresh.closesAt || null;
    const opensTs = parseTimestamp(finalOpens);
    const closesTs = parseTimestamp(finalCloses);

    let targetStatus: SurveyStatus = nextStatus;
    if (explicitStatus === 'draft') {
      targetStatus = 'draft';
      if (opensTs !== null && nowMs < opensTs) {
        finalOpens = null;
        run('UPDATE surveys SET opensAt = NULL WHERE id = ?', [id]);
      }
    } else if (targetStatus !== 'completed') {
      if (opensTs !== null && nowMs < opensTs) {
        // Future start date -> automatically scheduled (planned) when status !== 'draft'
        targetStatus = 'scheduled';
      } else if (closesTs !== null && nowMs > closesTs) {
        targetStatus = 'completed';
      } else if (opensVal === null && cur.status === 'scheduled' && reqStatus === undefined) {
        // Start date cleared on a scheduled survey -> revert to draft
        targetStatus = 'draft';
      } else if (targetStatus === 'scheduled' && opensTs !== null && nowMs >= opensTs) {
        targetStatus = 'published';
      }
    }

    let finalSlug = fresh.publicSlug;
    if ((targetStatus === 'scheduled' || targetStatus === 'published') && !finalSlug) {
      finalSlug = ensureUniqueSlug(fresh.name || cur.name, id);
    }
    const finalIsPublic = targetStatus === 'published' ? 1 : 0;
    const finalClosedAt = targetStatus === 'completed' ? (fresh.closedAt || new Date().toISOString()) : null;
    run(
      `UPDATE surveys SET status = ?, isPublic = ?, publicSlug = ?, closedAt = ? WHERE id = ?`,
      [targetStatus, finalIsPublic, finalSlug, finalClosedAt, id],
    );

    logActivity({
      req,
      type: 'survey_updated',
      module: 'surveys',
      description: `Обновлён опрос «${name || cur.name}»`,
    });
    const updated = get('SELECT * FROM surveys WHERE id = ?', [id]);
    res.json({ success: true, message: 'Обновлено', data: publicShape(updated) });
  } catch (error: any) {
    console.error('UpdateSurvey error:', error);
    res.status(error instanceof HttpError ? error.status : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

export const deleteSurvey = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const cur = get('SELECT id, name FROM surveys WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    // explicit cascade — old schemas may lack ON DELETE CASCADE
    run('DELETE FROM survey_questions WHERE surveyId = ?', [id]);
    run('DELETE FROM survey_responses WHERE surveyId = ?', [id]);
    run('DELETE FROM surveys WHERE id = ?', [id]);
    logActivity({
      req,
      type: 'survey_deleted',
      module: 'surveys',
      description: `Удалён опрос «${cur.name}»`,
    });
    res.json({ success: true, message: 'Удалено' });
  } catch (error: any) {
    console.error('DeleteSurvey error:', error);
    res.status(500).json({ success: false, error: error?.message || 'Ошибка удаления' });
  }
};

export const togglePublish = (req: AuthRequest, res: Response) => {
  try {
    // legacy alias — treat as flip published ↔ draft based on effective status
    const cur = get('SELECT * FROM surveys WHERE id = ?', [req.params.id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const st = computeEffectiveStatus(cur);
    req.body = { status: st === 'published' ? 'draft' : 'published' };
    return setStatus(req, res);
  } catch (error: any) {
    console.error('TogglePublish error:', error);
    res.status(error instanceof HttpError ? error.status : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

/** POST /surveys/:id/status { status, opensAt?, closesAt? } */
export const setStatus = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const cur = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });

    const nextRequested = normalizeStatus((req.body || {}).status);
    const opensAtRaw = (req.body || {}).opensAt;
    let opensAt: string | null = cur.opensAt || null;
    if (opensAtRaw === null || opensAtRaw === '') {
      opensAt = null;
    } else if (typeof opensAtRaw === 'string' && opensAtRaw) {
      const d = new Date(opensAtRaw);
      if (!isNaN(d.getTime())) opensAt = d.toISOString();
    }

    const closesAtRaw = (req.body || {}).closesAt;
    let closesAt: string | null = cur.closesAt || null;
    if (closesAtRaw === null || closesAtRaw === '') {
      closesAt = null;
    } else if (typeof closesAtRaw === 'string' && closesAtRaw) {
      const d = new Date(closesAtRaw);
      if (!isNaN(d.getTime())) closesAt = d.toISOString();
    }

    let next = nextRequested;
    const closesTs = parseTimestamp(closesAt);
    const nowMs = Date.now();

    // Explicit draft: clear future opensAt so a draft doesn't desync as 'scheduled'
    if (next === 'draft') {
      opensAt = null;
    }

    // Reopening (published) when closesAt is in the past: clear closesAt so survey actually reopens
    if (next === 'published' && closesTs !== null && nowMs > closesTs) {
      closesAt = null;
    }

    const opensTs = parseTimestamp(opensAt);
    // If trying to publish while opensAt is in the future, keep as scheduled
    if (next === 'published' && opensTs !== null && nowMs < opensTs) {
      next = 'scheduled';
    }

    let publicSlug = cur.publicSlug;
    if (next === 'scheduled' || next === 'published') {
      if (!publicSlug) {
        publicSlug = ensureUniqueSlug(cur.name, id);
      }
    }

    const closedAt = next === 'completed' ? new Date().toISOString() : null;
    const isPublic = next === 'published' ? 1 : 0;

    run(
      `UPDATE surveys SET status = ?, isPublic = ?, publicSlug = ?, opensAt = ?, closesAt = ?, closedAt = ?, updatedAt = datetime('now') WHERE id = ?`,
      [next, isPublic, publicSlug, opensAt, closesAt, closedAt, id],
    );
    const row = get('SELECT * FROM surveys WHERE id = ?', [id]);
    res.json({ success: true, data: publicShape(row) });
  } catch (error: any) {
    console.error('SetSurveyStatus error:', error);
    res.status(error instanceof HttpError ? error.status : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

/** Duplicate survey (questions copied, responses NOT) */
export const duplicateSurvey = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const cur = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });

    const newId = uuidv4();
    run(
      `INSERT INTO surveys
         (id, name, description, imageUrl, isAnonymous, publicSlug, isPublic, createdBy, thanksText, thanksRedirectUrl, createdAt, updatedAt, status)
       VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?, ?, datetime('now'), datetime('now'), 'draft')`,
      [
        newId,
        `${cur.name} (копия)`,
        cur.description || '',
        cur.imageUrl || '',
        cur.isAnonymous ? 1 : 0,
        req.user!.id,
        cur.thanksText || DEFAULT_THANKS,
        cur.thanksRedirectUrl || DEFAULT_THANKS_URL,
      ],
    );
    for (const q of withQuestions(id)) {
      run(
        `INSERT INTO survey_questions (id, surveyId, type, title, options, required, position)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), newId, q.type, q.title, JSON.stringify(q.options || []), q.required ? 1 : 0, q.position || 0],
      );
    }
    const row = get('SELECT * FROM surveys WHERE id = ?', [newId]);
    logActivity({
      req,
      type: 'survey_duplicated',
      module: 'surveys',
      description: `Создана копия опроса «${cur.name}»`,
    });
    res.status(201).json({
      success: true,
      data: {
        ...publicShape(row),
        questions: withQuestions(newId),
        responseCount: 0,
      },
    });
  } catch (error: any) {
    console.error('DuplicateSurvey error:', error);
    res.status(500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

export const ensureSurveySlug = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const cur = get('SELECT id, name, publicSlug FROM surveys WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    if (cur.publicSlug) {
      return res.json({ success: true, data: { publicSlug: cur.publicSlug } });
    }
    let slug = slugify(cur.name);
    for (let i = 0; i < 5 && get('SELECT 1 FROM surveys WHERE publicSlug = ? AND id != ?', [slug, id]); i++) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
    }
    run('UPDATE surveys SET publicSlug = ?, updatedAt = datetime(\'now\') WHERE id = ?', [slug, id]);
    res.json({ success: true, data: { publicSlug: slug } });
  } catch (error: any) {
    console.error('EnsureSurveySlug error:', error);
    res.status(500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

// ── Questions ─────────────────────────────────────────────────

export const createQuestion = (req: AuthRequest, res: Response) => {
  try {
    const surveyId = req.params.id;
    if (!get('SELECT 1 FROM surveys WHERE id = ?', [surveyId])) {
      return res.status(404).json({ success: false, error: 'Опрос не найден' });
    }
    const { type = 'choice', title, options = [], required = false, position } = req.body || {};
    if (!title || !String(title).trim()) throw new HttpError(400, 'Текст вопроса обязателен');
    if (type !== 'choice' && type !== 'open') throw new HttpError(400, 'Неизвестный тип вопроса');
    const maxPos = get('SELECT MAX(position) as m FROM survey_questions WHERE surveyId = ?', [surveyId])?.m ?? -1;
    const id = uuidv4();
    run(
      `INSERT INTO survey_questions (id, surveyId, type, title, options, required, position)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, surveyId, type, String(title).trim(), JSON.stringify(Array.isArray(options) ? options : []), required ? 1 : 0,
        typeof position === 'number' ? position : maxPos + 1],
    );
    const q = get('SELECT * FROM survey_questions WHERE id = ?', [id]);
    res.status(201).json({ success: true, data: { ...q, options: JSON.parse(q.options || '[]') } });
  } catch (error: any) {
    console.error('CreateQuestion error:', error);
    res.status(error instanceof HttpError ? 400 : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

export const updateQuestion = (req: AuthRequest, res: Response) => {
  try {
    const { id, questionId } = req.params;
    const cur = get('SELECT * FROM survey_questions WHERE id = ? AND surveyId = ?', [questionId, id]);
    if (!cur) return res.status(404).json({ success: false, error: 'Вопрос не найден' });
    const { title, type, options, required } = req.body || {};
    run(
      `UPDATE survey_questions SET
         title = COALESCE(?, title),
         type = COALESCE(?, type),
         options = COALESCE(?, options),
         required = COALESCE(?, required)
       WHERE id = ?`,
      [
        typeof title === 'string' && title.trim() ? title.trim() : null,
        type === 'choice' || type === 'open' ? type : null,
        Array.isArray(options) ? JSON.stringify(options) : null,
        typeof required === 'boolean' ? (required ? 1 : 0) : null,
        questionId,
      ],
    );
    const q = get('SELECT * FROM survey_questions WHERE id = ?', [questionId]);
    res.json({ success: true, data: { ...q, options: JSON.parse(q.options || '[]') } });
  } catch (error) {
    console.error('UpdateQuestion error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteQuestion = (req: AuthRequest, res: Response) => {
  try {
    run('DELETE FROM survey_questions WHERE id = ? AND surveyId = ?', [req.params.questionId, req.params.id]);
    res.json({ success: true, message: 'Удалено' });
  } catch (error) {
    console.error('DeleteQuestion error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const reorderQuestions = (req: AuthRequest, res: Response) => {
  try {
    const { order } = req.body || {};
    if (!Array.isArray(order)) throw new HttpError(400, 'Нужен массив order');
    order.forEach((qid: string, i: number) => {
      run('UPDATE survey_questions SET position = ? WHERE id = ? AND surveyId = ?', [i, qid, req.params.id]);
    });
    res.json({ success: true, data: withQuestions(req.params.id) });
  } catch (error: any) {
    console.error('ReorderQuestions error:', error);
    res.status(error instanceof HttpError ? 400 : 500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};

// ── Stats ─────────────────────────────────────────────────────

export const getSurveyStats = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const survey = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден' });

    const questions = withQuestions(id);
    const responses = query(
      'SELECT * FROM survey_responses WHERE surveyId = ? ORDER BY datetime(createdAt) DESC',
      [id],
    );

    const isAnon = !!survey.isAnonymous;
    const stats = questions.map((q: any) => {
      if (q.type === 'choice') {
        const counts: Record<string, number> = {};
        (q.options as string[]).forEach((o) => { counts[o] = 0; });
        let total = 0;
        for (const r of responses) {
          let a: any = {};
          try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
          const v = a[q.id];
          if (typeof v === 'string' && v in counts) {
            counts[v] += 1;
            total += 1;
          }
        }
        const distribution = (q.options as string[]).map((o) => ({
          option: o,
          count: counts[o] || 0,
          percent: total ? Math.round(((counts[o] || 0) / total) * 1000) / 10 : 0,
        }));
        return { ...q, total, distribution, openAnswers: [], openAnswersDetailed: [] };
      }
      const openAnswers: string[] = [];
      const openAnswersDetailed: Array<{ text: string; author: string; createdAt: string | null }> = [];
      for (const r of responses) {
        let a: any = {};
        try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
        const v = a[q.id];
        if (typeof v === 'string' && v.trim()) {
          openAnswers.push(v.trim());
          openAnswersDetailed.push({
            text: v.trim(),
            author: isAnon ? '' : (r.contactName || r.contactEmail || r.contactPhone || '').trim(),
            createdAt: toIsoUtc(r.createdAt),
          });
        }
      }
      return { ...q, total: openAnswers.length, distribution: [], openAnswers, openAnswersDetailed };
    });

    res.json({
      success: true,
      data: {
        survey: { ...publicShape(survey), questions: withQuestions(id) },
        responseCount: responses.length,
        lastResponseAt: toIsoUtc(responses[0]?.createdAt),
        stats,
        responses: responses.map((r: any) => ({
          ...r,
          createdAt: toIsoUtc(r.createdAt) || r.createdAt,
          answers: JSON.parse(r.answers || '{}'),
        })),
        byDay: (() => {
          const dayMap = new Map<string, number>();
          for (const r of responses) {
            const day = toReportDayKey(r.createdAt);
            if (!day) continue;
            dayMap.set(day, (dayMap.get(day) || 0) + 1);
          }
          const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: REPORT_TZ });
          const [ty, tm, td] = todayKey.split('-').map(Number);
          const arr: { date: string; count: number }[] = [];
          for (let i = 29; i >= 0; i--) {
            const d = new Date(Date.UTC(ty, tm - 1, td - i));
            const key = d.toISOString().slice(0, 10);
            arr.push({ date: key, count: dayMap.get(key) || 0 });
          }
          return arr;
        })(),
      },
    });
  } catch (error) {
    console.error('GetSurveyStats error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Export ────────────────────────────────────────────────────

export const exportCSV = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const survey = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const questions = withQuestions(id);
    const responses = query('SELECT * FROM survey_responses WHERE surveyId = ? ORDER BY datetime(createdAt) ASC', [id]);

    const head = ['Дата', 'ФИО', 'Телефон', 'Email', ...questions.map((q: any) => q.title)];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [head.map(esc).join(';')];
    for (const r of responses) {
      let a: any = {};
      try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
      lines.push([
        fmtRu(r.createdAt), r.contactName, r.contactPhone, r.contactEmail,
        ...questions.map((q: any) => (a[q.id] ?? '')),
      ].map(esc).join(';'));
    }
    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="survey_${id}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error('ExportSurveyCSV error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const exportPDF = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const survey = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const questions = withQuestions(id);
    const responses = query('SELECT * FROM survey_responses WHERE surveyId = ? ORDER BY datetime(createdAt) ASC', [id]);
    const blur = String(req.query.blur || '') === '1';

    const escHtml = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rowsFor = (q: any) => {
      if (q.type === 'choice') {
        const counts: Record<string, number> = {};
        (q.options as string[]).forEach((o) => { counts[o] = 0; });
        let total = 0;
        for (const r of responses) {
          let a: any = {};
          try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
          const v = a[q.id];
          if (typeof v === 'string' && v in counts) { counts[v] += 1; total += 1; }
        }
        return (q.options as string[]).map((o) => {
          const c = counts[o] || 0;
          const pct = total ? Math.round((c / total) * 1000) / 10 : 0;
          return `<tr><td>${escHtml(o)}</td><td>${c} чел.</td><td>${pct}%</td></tr>`;
        }).join('');
      }
      const texts: string[] = [];
      for (const r of responses) {
        let a: any = {};
        try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
        const v = a[q.id];
        if (typeof v === 'string' && v.trim()) texts.push(blur ? maskTextPII(v.trim()) : v.trim());
      }
      return texts.map((t) => `<tr><td colspan="3">${escHtml(t)}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>';
    };

    const maskName = (name: string) => {
      const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return '—';
      return parts.map((p, idx) => (idx === 0 ? p : `${p[0]}.`)).join(' ');
    };
    const maskPhoneStr = (p: string) => {
      const s = String(p || '').trim();
      if (!s) return '—';
      return s.length > 4 ? s.slice(0, -4) + '****' : '****';
    };
    const maskEmailStr = (e: string) => {
      const s = String(e || '').trim();
      if (!s || !s.includes('@')) return s ? '***' : '—';
      const [u, d] = s.split('@');
      return `${u.slice(0, 1)}***@${d}`;
    };

    const participantsPdfSection = (!survey.isAnonymous && responses.length > 0)
      ? `
<h2>Участники и контактные данные (${responses.length})</h2>
<table>
  <thead>
    <tr>
      <th style="width:36px">№</th>
      <th>Дата</th>
      <th>ФИО</th>
      <th>Телефон</th>
      <th>Email</th>
      ${questions.map((q: any) => `<th>${escHtml(q.title)}</th>`).join('')}
    </tr>
  </thead>
  <tbody>
    ${responses.map((r: any, idx: number) => {
      let a: any = {};
      try { a = JSON.parse(r.answers || '{}'); } catch { /* skip */ }
      const nameVal = blur ? maskName(r.contactName) : (r.contactName || '—');
      const phoneVal = blur ? maskPhoneStr(r.contactPhone) : (r.contactPhone || '—');
      const emailVal = blur ? maskEmailStr(r.contactEmail) : (r.contactEmail || '—');
      return `<tr>
        <td>${idx + 1}</td>
        <td>${escHtml(fmtRu(r.createdAt))}</td>
        <td>${escHtml(nameVal)}</td>
        <td>${escHtml(phoneVal)}</td>
        <td>${escHtml(emailVal)}</td>
        ${questions.map((q: any) => {
          const val = a[q.id] ?? '';
          return `<td>${escHtml(blur && q.type === 'open' ? maskTextPII(String(val)) : String(val || '—'))}</td>`;
        }).join('')}
      </tr>`;
    }).join('')}
  </tbody>
</table>`
      : '';

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(survey.name)} · NEXUS CRM</title>
<style>
@page { margin: 16mm 14mm; }
body{font-family:system-ui,sans-serif;color:#111;margin:0;padding:0}
.brand{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #00c853;padding-bottom:10px;margin-bottom:18px}
.brand h1{font-size:16px;margin:0;letter-spacing:.12em;color:#00c853;text-transform:uppercase}
.brand .sub{font-size:11px;color:#888;letter-spacing:.08em}
h2{font-size:14px;margin:22px 0 8px;break-after:avoid}
.meta{color:#666;font-size:11px;margin-bottom:6px}
.total{display:inline-block;background:#00c853;color:#fff;font-size:13px;font-weight:700;
  padding:8px 16px;border-radius:8px;margin:6px 0 14px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}
th,td{border:1px solid #ddd;padding:5px 7px;text-align:left;vertical-align:top}
th{background:#f3f4f6}
tr{break-inside:avoid}
.foot{margin-top:28px;padding-top:10px;border-top:1px solid #ddd;display:flex;justify-content:space-between;
  font-size:10px;color:#999;letter-spacing:.04em;break-inside:avoid}
@media print { button{display:none} }
</style></head><body>
<div class="brand">
  <h1>NEXUS CRM</h1>
  <div class="sub">ОТЧЁТ ПО ОПРОСУ</div>
</div>
<h2 style="margin-top:0">${escHtml(survey.name)}</h2>
<div class="total">ПРОГОЛОСОВАЛО: ${responses.length} ${responses.length === 1 ? 'ЧЕЛОВЕК' : 'ЧЕЛ.'}</div>
<div class="meta">сформировано ${fmtRu(new Date().toISOString())} (${REPORT_TZ})${blur ? ' · ДАННЫЕ ОБЕЗЛИЧЕНЫ (PDF с блюром)' : ''}</div>
${questions.map((q: any) => `
<h2>${escHtml(q.title)} <small style="color:#666;font-weight:400">(${q.type === 'choice' ? 'варианты' : 'открытый'})</small></h2>
<table><thead><tr>${q.type === 'choice' ? '<th>Вариант</th><th>Чел.</th><th>%</th>' : '<th>Ответ</th>'}</tr></thead>
<tbody>${rowsFor(q)}</tbody></table>`).join('')}
${participantsPdfSection}
<div class="foot">
  <span>NEXUS CRM · nexus-liberty.online</span>
  <span>${fmtRu(new Date().toISOString())}</span>
</div>
<script>window.onload=()=>window.print()</script>
</body></html>`;
    res.send(html);
  } catch (error) {
    console.error('ExportSurveyPDF error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Pretty standalone HTML report (download) */
export const exportHTML = (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id;
    const survey = get('SELECT * FROM surveys WHERE id = ?', [id]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const questions = withQuestions(id);
    const responses = query('SELECT * FROM survey_responses WHERE surveyId = ? ORDER BY datetime(createdAt) ASC', [id]);
    const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

    const answerOf = (r: any, qid: string) => {
      try {
        const a = JSON.parse(r.answers || '{}');
        return a[qid];
      } catch {
        return undefined;
      }
    };

    const blocks = questions.map((q: any) => {
      if (q.type === 'choice') {
        const counts: Record<string, number> = {};
        (q.options as string[]).forEach((o) => { counts[o] = 0; });
        let total = 0;
        for (const r of responses) {
          const v = answerOf(r, q.id);
          if (typeof v === 'string' && v in counts) { counts[v] += 1; total += 1; }
        }
        const rows = (q.options as string[]).map((o) => {
          const c = counts[o] || 0;
          const pct = total ? Math.round((c / total) * 1000) / 10 : 0;
          return `<div class="row">
            <div class="lab">${esc(o)}</div>
            <div class="num">${c} чел.</div>
            <div class="num pct">${pct.toFixed(1)}%</div>
            <div class="barwrap"><div class="bar" style="width:${pct}%"></div></div>
          </div>`;
        }).join('');
        return `<div class="q"><h3>${esc(q.title)}</h3>${rows}</div>`;
      }
      const texts: string[] = [];
      for (const r of responses) {
        const v = answerOf(r, q.id);
        if (typeof v === 'string' && v.trim()) texts.push(v.trim());
      }
      const rows = texts.map((t, i) => `<div class="open"><span class="n">${i + 1}.</span> ${esc(t)}</div>`).join('')
        || '<div class="open">—</div>';
      return `<div class="q"><h3>${esc(q.title)}</h3>${rows}</div>`;
    }).join('');

    const participantsHtmlSection = (!survey.isAnonymous && responses.length > 0)
      ? `<div class="q">
          <h3>Участники и ответы (${responses.length})</h3>
          <div style="overflow-x:auto">
            <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px">
              <thead>
                <tr>
                  <th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">№</th>
                  <th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">Дата</th>
                  <th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">ФИО</th>
                  <th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">Телефон</th>
                  <th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">Email</th>
                  ${questions.map((q: any) => `<th style="border-bottom:1px solid rgba(255,255,255,.12);padding:8px 6px;text-align:left;color:var(--mut)">${esc(q.title)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${responses.map((r: any, idx: number) => `<tr>
                  <td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px;color:var(--mut)">${idx + 1}</td>
                  <td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px;white-space:nowrap">${esc(fmtRu(r.createdAt))}</td>
                  <td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px;font-weight:600">${esc(r.contactName || '—')}</td>
                  <td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px;color:var(--acc)">${esc(r.contactPhone || '—')}</td>
                  <td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px">${esc(r.contactEmail || '—')}</td>
                  ${questions.map((q: any) => {
                    const val = answerOf(r, q.id);
                    return `<td style="border-bottom:1px solid rgba(255,255,255,.06);padding:8px 6px">${esc(val != null && val !== '' ? String(val) : '—')}</td>`;
                  }).join('')}
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`
      : '';

    const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(survey.name)} · NEXUS CRM</title>
<style>
:root{--acc:#00c853;--bg:#0c0e14;--card:#141824;--text:#e8e8ec;--mut:#8b8b9a}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);padding:28px 20px 60px}
.wrap{max-width:960px;margin:0 auto}
.brand{display:flex;align-items:center;justify-content:space-between;gap:12px;
  border-bottom:2px solid var(--acc);padding-bottom:12px;margin-bottom:20px}
.brand h1{margin:0;font-size:15px;letter-spacing:.18em;color:var(--acc)}
.brand span{font-size:11px;color:var(--mut);letter-spacing:.12em}
h2.title{margin:0 0 6px;font-size:22px}
.meta{color:var(--mut);font-size:12px;margin-bottom:16px}
.total{display:inline-flex;align-items:center;gap:8px;background:rgba(0,200,83,.15);
  border:1px solid rgba(0,200,83,.35);color:var(--acc);font-weight:700;font-size:14px;
  padding:10px 18px;border-radius:12px;margin-bottom:22px}
.q{background:var(--card);border:1px solid rgba(255,255,255,.06);border-radius:14px;padding:16px;margin-bottom:14px}
.q h3{margin:0 0 12px;font-size:14px;font-weight:600;line-height:1.45}
.row{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.row .lab{flex:0 0 36%;font-size:12px;color:#c8c8d0;line-height:1.35}
.row .num{flex:0 0 70px;font-size:12px;text-align:right;color:var(--acc);font-variant-numeric:tabular-nums}
.barwrap{flex:1;height:8px;background:rgba(255,255,255,.06);border-radius:99px;overflow:hidden}
.bar{height:100%;background:var(--acc);border-radius:99px;opacity:.9}
.open{background:rgba(255,255,255,.03);border-radius:10px;padding:10px 12px;font-size:13px;
  line-height:1.5;margin-bottom:8px;border:1px solid rgba(255,255,255,.05)}
.open .n{color:var(--mut);margin-right:6px}
.foot{margin-top:28px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);
  display:flex;justify-content:space-between;font-size:11px;color:var(--mut);letter-spacing:.06em}
</style></head><body><div class="wrap">
<div class="brand"><h1>NEXUS CRM</h1><span>ОТЧЁТ ПО ОПРОСУ</span></div>
<h2 class="title">${esc(survey.name)}</h2>
<div class="total">ПРОГОЛОСОВАЛО: ${responses.length} ${responses.length === 1 ? 'ЧЕЛОВЕК' : 'ЧЕЛ.'}</div>
<div class="meta">сформировано ${fmtRu(new Date().toISOString())} (${REPORT_TZ})</div>
${blocks}
${participantsHtmlSection}
<div class="foot"><span>NEXUS CRM · nexus-liberty.online</span><span>${fmtRu(new Date().toISOString())}</span></div>
</div></body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="survey_${id}.html"`);
    res.send(html);
  } catch (error) {
    console.error('ExportSurveyHTML error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
