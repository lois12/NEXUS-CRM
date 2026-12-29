import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { get, query, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

const DEFAULT_THANKS = 'Спасибо что уделили время и проши опрос, Ваше мнение важно для нас';
const DEFAULT_THANKS_URL = 'https://visit-norilsk.ru';
const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Krasnoyarsk';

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

function safeJson(s: any): any[] {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Public: live stats page data by slug (no auth, published/scheduled/completed — draft returns 404) */
export const getPublicSurveyStats = (req: AuthRequest, res: Response) => {
  try {
    const survey = get('SELECT * FROM surveys WHERE publicSlug = ?', [req.params.slug]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден или не опубликован' });
    const mode = getPublicSurveyMode(survey);
    if (mode === 'draft') return res.status(404).json({ success: false, error: 'Опрос не найден или не опубликован' });

    const questions = query(
      'SELECT * FROM survey_questions WHERE surveyId = ? ORDER BY position ASC, createdAt ASC',
      [survey.id],
    ).map((q: any) => ({ ...q, options: safeJson(q.options) }));
    const responses = query(
      'SELECT * FROM survey_responses WHERE surveyId = ? ORDER BY datetime(createdAt) ASC',
      [survey.id],
    );

    const answerOf = (r: any, qid: string) => {
      try {
        const a = JSON.parse(r.answers || '{}');
        return a[qid];
      } catch {
        return undefined;
      }
    };

    const stats = questions.map((q: any) => {
      if (q.type === 'choice') {
        const counts: Record<string, number> = {};
        (q.options as string[]).forEach((o: string) => { counts[o] = 0; });
        let total = 0;
        for (const r of responses) {
          const v = answerOf(r, q.id);
          if (typeof v === 'string' && v in counts) {
            counts[v] += 1;
            total += 1;
          }
        }
        return {
          id: q.id,
          type: 'choice',
          title: q.title,
          total,
          distribution: (q.options as string[]).map((o) => ({
            option: o,
            count: counts[o] || 0,
            percent: total ? Math.round(((counts[o] || 0) / total) * 1000) / 10 : 0,
          })),
          openAnswers: [],
        };
      }
      const openAnswers: string[] = [];
      for (const r of responses) {
        const v = answerOf(r, q.id);
        if (typeof v === 'string' && v.trim()) openAnswers.push(v.trim());
      }
      return { id: q.id, type: 'open', title: q.title, total: openAnswers.length, distribution: [], openAnswers };
    });

    // votes per day (last 30 days in REPORT_TZ)
    const byDay: { date: string; count: number }[] = [];
    const dayMap = new Map<string, number>();
    for (const r of responses) {
      const day = toReportDayKey(r.createdAt);
      if (!day) continue;
      dayMap.set(day, (dayMap.get(day) || 0) + 1);
    }
    const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: REPORT_TZ });
    const [ty, tm, td] = todayKey.split('-').map(Number);
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.UTC(ty, tm - 1, td - i));
      const key = d.toISOString().slice(0, 10);
      byDay.push({ date: key, count: dayMap.get(key) || 0 });
    }

    res.json({
      success: true,
      data: {
        name: survey.name,
        description: survey.description,
        responseCount: responses.length,
        updatedAt: survey.updatedAt,
        stats,
        byDay,
      },
    });
  } catch (error) {
    console.error('GetPublicSurveyStats error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

function normalizeStatus(raw: any, isPublic?: any): string {
  const s = String(raw || '').toLowerCase();
  if (s === 'scheduled' || s === 'published' || s === 'completed') return s;
  return isPublic ? 'published' : 'draft';
}

function parseTs(raw: unknown): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}

function getPublicSurveyMode(row: any, nowMs = Date.now()): 'draft' | 'scheduled' | 'open' | 'completed' {
  const rawStatus = normalizeStatus(row?.status, row?.isPublic);
  if (rawStatus === 'draft') return 'draft';
  if (rawStatus === 'completed') return 'completed';

  const opensTs = parseTs(row?.opensAt);
  const closesTs = parseTs(row?.closesAt);

  if (closesTs !== null && nowMs > closesTs) return 'completed';
  if (opensTs !== null && nowMs < opensTs) return 'scheduled';
  if (rawStatus === 'scheduled' && opensTs !== null && nowMs >= opensTs) return 'open';
  if (rawStatus === 'published') return 'open';
  return 'scheduled';
}

/** Public: survey form by slug (no auth) */
export const getPublicSurvey = (req: AuthRequest, res: Response) => {
  try {
    const row = get('SELECT * FROM surveys WHERE publicSlug = ?', [req.params.slug]);
    if (!row) return res.status(404).json({ success: false, error: 'Опрос не найден' });
    const mode = getPublicSurveyMode(row);
    if (mode === 'draft') return res.status(404).json({ success: false, error: 'Опрос не найден или не опубликован' });

    const thanksText = row.thanksText || DEFAULT_THANKS;
    const thanksRedirectUrl = row.thanksRedirectUrl || DEFAULT_THANKS_URL;

    if (mode === 'completed') {
      return res.json({
        success: true,
        data: {
          mode: 'completed',
          id: row.id,
          name: row.name,
          description: row.description,
          imageUrl: row.imageUrl,
          thanksText,
          thanksRedirectUrl,
          questions: [],
        },
      });
    }

    if (mode === 'scheduled') {
      return res.json({
        success: true,
        data: {
          mode: 'scheduled',
          id: row.id,
          name: row.name,
          description: row.description,
          imageUrl: row.imageUrl,
          opensAt: row.opensAt ? new Date(row.opensAt).toISOString() : null,
          thanksText,
          thanksRedirectUrl,
          questions: [],
        },
      });
    }

    const questions = query(
      'SELECT * FROM survey_questions WHERE surveyId = ? ORDER BY position ASC, createdAt ASC',
      [row.id],
    ).map((q: any) => ({ ...q, options: safeJson(q.options) }));
    const responseCount = get('SELECT COUNT(*) as c FROM survey_responses WHERE surveyId = ?', [row.id])?.c || 0;
    res.json({
      success: true,
      data: {
        mode: 'open',
        id: row.id,
        name: row.name,
        description: row.description,
        imageUrl: row.imageUrl,
        isAnonymous: !!row.isAnonymous,
        opensAt: row.opensAt ? new Date(row.opensAt).toISOString() : null,
        closesAt: row.closesAt ? new Date(row.closesAt).toISOString() : null,
        thanksText,
        thanksRedirectUrl,
        responseCount,
        questions,
      },
    });
  } catch (error) {
    console.error('GetPublicSurvey error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Public: submit response (1 per device per survey) */
export const submitSurveyResponse = (req: AuthRequest, res: Response) => {
  try {
    const survey = get('SELECT * FROM surveys WHERE publicSlug = ?', [req.params.slug]);
    if (!survey) return res.status(404).json({ success: false, error: 'Опрос не найден или не опубликован' });
    const mode = getPublicSurveyMode(survey);
    if (mode === 'scheduled') {
      return res.status(400).json({ success: false, error: 'Опрос ещё не открылся' });
    }
    if (mode !== 'open') {
      return res.status(400).json({ success: false, error: 'Приём ответов сейчас закрыт' });
    }

    const {
      deviceId = '',
      contactName = '',
      contactPhone = '',
      contactEmail = '',
      answers = {},
      consent = false,
    } = req.body || {};

    const dev = String(deviceId || '').trim().slice(0, 64);
    if (!dev) throw new HttpError(400, 'Не передан идентификатор устройства');

    if (!survey.isAnonymous) {
      if (!String(contactName).trim()) throw new HttpError(400, 'Укажите ФИО');
      if (!String(contactPhone).trim()) throw new HttpError(400, 'Укажите телефон');
      if (!String(contactEmail).trim()) throw new HttpError(400, 'Укажите email');
    }

    // consent proof (152-FZ) — public forms always require explicit consent === true
    if (consent !== true) throw new HttpError(400, 'Нужно согласие на обработку персональных данных');

    // one response per device
    const existing = get(
      'SELECT id FROM survey_responses WHERE surveyId = ? AND deviceId = ?',
      [survey.id, dev],
    );
    if (existing) throw new HttpError(400, 'Вы уже проходили этот опрос');

    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw new HttpError(400, 'Некорректные ответы');
    }

    const questions = query(
      'SELECT * FROM survey_questions WHERE surveyId = ? ORDER BY position ASC, createdAt ASC',
      [survey.id],
    ).map((q: any) => ({ ...q, options: safeJson(q.options) }));

    const cleanAnswers: Record<string, string> = {};
    for (const q of questions) {
      const qid = String(q.id);
      const rawVal = answers[qid];
      const val = typeof rawVal === 'string' ? rawVal.trim() : (rawVal != null ? String(rawVal).trim() : '');
      if (q.required && !val) {
        throw new HttpError(400, `Ответьте на обязательный вопрос: ${q.title}`);
      }
      if (!val) continue;
      if (q.type === 'choice') {
        const allowed = Array.isArray(q.options) ? q.options.map((o: any) => String(o)) : [];
        if (!allowed.includes(val)) {
          throw new HttpError(400, `Недопустимый вариант ответа в вопросе «${q.title}»`);
        }
      }
      cleanAnswers[qid] = val;
    }

    const consentIp = (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64);

    run(
      `INSERT INTO survey_responses
         (id, surveyId, deviceId, userId, contactName, contactPhone, contactEmail, answers, consent, consentAt, consentIp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
      [
        uuidv4(),
        survey.id,
        dev,
        null,
        survey.isAnonymous ? '' : String(contactName).trim(),
        survey.isAnonymous ? '' : String(contactPhone).trim(),
        survey.isAnonymous ? '' : String(contactEmail).trim(),
        JSON.stringify(cleanAnswers),
        1,
        consentIp,
      ],
    );

    res.status(201).json({
      success: true,
      message: 'Спасибо за ответ!',
      data: {
        thanksText: survey.thanksText || DEFAULT_THANKS,
        thanksRedirectUrl: survey.thanksRedirectUrl || DEFAULT_THANKS_URL,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    if (String(error?.message || '').includes('UNIQUE')) {
      return res.status(400).json({ success: false, error: 'Вы уже проходили этот опрос' });
    }
    console.error('SubmitSurvey error:', error);
    res.status(500).json({ success: false, error: error?.message || 'Ошибка сервера' });
  }
};
