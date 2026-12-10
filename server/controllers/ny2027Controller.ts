import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';

/**
 * NY2027 — результаты новогодней игры «поймай мандарин».
 * Публичный submit с сайтов, куда встроен скрипт (Тильда).
 * Рейтинг: сначала по количеству мандаринов, затем по времени отправки.
 */

export const submitNy2027Result = (req: Request, res: Response) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    const score = Math.floor(Number(req.body?.score) || 0);

    if (name.length < 2) {
      return res.status(400).json({ success: false, error: 'Укажите имя' });
    }
    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({ success: false, error: 'Укажите телефон' });
    }
    if (!Number.isFinite(score) || score < 0 || score > 100000) {
      return res.status(400).json({ success: false, error: 'Некорректный счёт' });
    }

    // таймер охоты: старт от первого мандарина, финиш при полном сборе
    const rawDur = req.body?.durationMs;
    const durationMs = rawDur == null || rawDur === '' ? null : Math.floor(Number(rawDur));
    if (durationMs !== null && (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 86400000 * 30)) {
      return res.status(400).json({ success: false, error: 'Некорректное время прохождения' });
    }
    const normIso = (val: unknown): string | null => {
      if (val == null || val === '') return null;
      const s = String(val);
      return Number.isFinite(Date.parse(s)) ? s : null;
    };
    const startedAt = normIso(req.body?.startedAt);
    const finishedAt = normIso(req.body?.finishedAt);

    const existing = get('SELECT id FROM ny2027_results WHERE phone = ?', [phone]);
    if (existing) {
      return res.status(409).json({
        success: false,
        code: 'PHONE_EXISTS',
        error: 'Этот телефон уже записан',
      });
    }

    const id = uuidv4();
    run(
      `INSERT INTO ny2027_results (id, name, phone, score, ip, userAgent, durationMs, startedAt, finishedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        phone,
        score,
        String(req.ip || '').slice(0, 64),
        String(req.headers['user-agent'] || '').slice(0, 200),
        durationMs,
        startedAt,
        finishedAt,
      ]
    );

    res.status(201).json({ success: true, data: { id, name, phone, score, durationMs } });
  } catch (error) {
    // гонка двух одновременных вставок одного телефона → unique index
    const msg = String((error as Error)?.message || '');
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({
        success: false,
        code: 'PHONE_EXISTS',
        error: 'Этот телефон уже записан',
      });
    }
    console.error('submitNy2027Result error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админский рейтинг: количество ↓, затем время прохождения ↑ (кто быстрее — тот выше) */
export const listNy2027Results = (req: AuthRequest, res: Response) => {
  try {
    const { total, flagMinutes } = flagLimits();
    const rows = query<{ score: number; durationMs: number | null }>(
      `SELECT id, name, phone, score, submittedAt, durationMs, startedAt, finishedAt
       FROM ny2027_results
       ORDER BY score DESC, (durationMs IS NULL) ASC, durationMs ASC, submittedAt ASC
       LIMIT 1000`
    );
    res.json({
      success: true,
      data: rows.map((r) => ({ ...r, flag: flagReasonFor(r, total, flagMinutes) })),
    });
  } catch (error) {
    console.error('listNy2027Results error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteNy2027Result = (req: AuthRequest, res: Response) => {
  try {
    run('DELETE FROM ny2027_results WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    console.error('deleteNy2027Result error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/* ───────── настройки игры: включение по расписанию, раунды ───────── */

interface Ny2027SettingsRow {
  id: string;
  enabled: number;
  startsAt: string | null;
  endsAt: string | null;
  round: number;
  updatedAt: string;
  decor: string | null;
  mandarinsTotal: number | null;
  flagMinutes: number | null;
}

function parseDecor(raw: string | null): Record<string, boolean> | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

function getSettingsRow(): Ny2027SettingsRow {
  const row = get<Ny2027SettingsRow>(`SELECT * FROM ny2027_settings WHERE id = 'default'`);
  if (row) return row;
  run(`INSERT OR IGNORE INTO ny2027_settings (id, enabled, startsAt, endsAt, round)
       VALUES ('default', 1, NULL, NULL, 1)`, [], true);
  return get<Ny2027SettingsRow>(`SELECT * FROM ny2027_settings WHERE id = 'default'`)!;
}

const DEFAULT_FLAG_MINUTES = 30;
const DEFAULT_TOTAL = 2027;

/**
 * Подозрительный результат для ручной проверки перед вручением призов:
 * счёт больше лимита, либо полный сбор быстрее N минут.
 */
export function flagReasonFor(
  row: { score: number; durationMs: number | null },
  total: number,
  flagMinutes: number
): string | null {
  if (row.score > total) return 'счёт больше лимита';
  if (
    row.score > 0 &&
    row.score >= total &&
    row.durationMs != null &&
    row.durationMs < flagMinutes * 60000
  ) {
    return 'полный сбор за ' + Math.max(1, Math.round(row.durationMs / 60000)) + ' мин';
  }
  return null;
}

function flagLimits(): { total: number; flagMinutes: number } {
  const s = getSettingsRow();
  return {
    total: s.mandarinsTotal != null && s.mandarinsTotal > 0 ? s.mandarinsTotal : DEFAULT_TOTAL,
    flagMinutes: s.flagMinutes != null && s.flagMinutes > 0 ? s.flagMinutes : DEFAULT_FLAG_MINUTES,
  };
}

function isActiveRow(row: Ny2027SettingsRow): boolean {
  // рубильник «Мандарины включены» — жёсткий выключатель: нет игры вообще.
  // Даты (если заданы) уточняют окно: в окне — игра, вне окна — нет.
  if (!row.enabled) return false;
  const now = Date.now();
  if (row.startsAt) {
    const t = Date.parse(row.startsAt);
    if (Number.isFinite(t) && now < t) return false;
  }
  if (row.endsAt) {
    const t = Date.parse(row.endsAt);
    if (Number.isFinite(t) && now > t) return false;
  }
  return true;
}

/** Публичное состояние игры: мандарины активны сейчас или нет + номер раунда */
export const getNy2027State = (req: Request, res: Response) => {
  try {
    const row = getSettingsRow();
    res.json({
      success: true,
      data: {
        enabled: !!row.enabled,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        round: row.round,
        active: isActiveRow(row),
        decor: parseDecor(row.decor),
        total: row.mandarinsTotal,
      },
    });
  } catch (error) {
    console.error('getNy2027State error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Публичная проверка: существует ли результат с таким телефоном (для перепрохождения) */
export const checkNy2027Result = (req: Request, res: Response) => {
  try {
    const phone = String(req.query?.phone || '').replace(/\D/g, '');
    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({ success: false, error: 'Укажите телефон' });
    }
    const existing = get('SELECT id FROM ny2027_results WHERE phone = ?', [phone]);
    res.json({ success: true, data: { exists: !!existing } });
  } catch (error) {
    console.error('checkNy2027Result error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админ: текущие настройки */
export const getNy2027Settings = (req: AuthRequest, res: Response) => {
  try {
    const row = getSettingsRow();
    res.json({
      success: true,
      data: {
        enabled: !!row.enabled,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        round: row.round,
        active: isActiveRow(row),
        decor: parseDecor(row.decor),
        total: row.mandarinsTotal,
        flagMinutes: row.flagMinutes,
        updatedAt: row.updatedAt,
      },
    });
  } catch (error) {
    console.error('getNy2027Settings error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админ: включить/выключить и задать окно включения (часы/минуты/даты) */
export const updateNy2027Settings = (req: AuthRequest, res: Response) => {
  try {
    const row = getSettingsRow();
    const body = req.body || {};

    const nextEnabled = body.enabled === undefined ? row.enabled : (body.enabled ? 1 : 0);
    const normTime = (val: unknown, prev: string | null): string | null => {
      if (val === undefined) return prev;
      if (val === null || val === '') return null;
      const s = String(val);
      return Number.isFinite(Date.parse(s)) ? s : null;
    };
    const nextStart = normTime(body.startsAt, row.startsAt);
    const nextEnd = normTime(body.endsAt, row.endsAt);

    // новогодний декор: объект с вкл/выкл по каждому эффекту
    let nextDecor = row.decor;
    if (body.decor !== undefined) {
      nextDecor = body.decor == null ? null : JSON.stringify(body.decor);
    }

    // сколько мандаринов всего на сайте (null = стандартные 2027 в скрипте)
    let nextTotal = row.mandarinsTotal;
    if (body.total !== undefined) {
      if (body.total == null || body.total === '') {
        nextTotal = null;
      } else {
        const t = Math.floor(Number(body.total));
        if (!Number.isFinite(t) || t < 1 || t > 100000) {
          return res.status(400).json({ success: false, error: 'Количество мандаринов: от 1 до 100000' });
        }
        nextTotal = t;
      }
    }

    let nextFlagMinutes = row.flagMinutes;
    if (body.flagMinutes !== undefined) {
      if (body.flagMinutes == null || body.flagMinutes === '') {
        nextFlagMinutes = null;
      } else {
        const f = Math.floor(Number(body.flagMinutes));
        if (!Number.isFinite(f) || f < 1 || f > 1440) {
          return res.status(400).json({ success: false, error: 'Порог проверки: от 1 до 1440 минут' });
        }
        nextFlagMinutes = f;
      }
    }

    if (nextStart && nextEnd && Date.parse(nextStart) > Date.parse(nextEnd)) {
      return res.status(400).json({ success: false, error: 'Время старта позже времени финиша' });
    }

    run(
      `UPDATE ny2027_settings SET enabled = ?, startsAt = ?, endsAt = ?, decor = ?, mandarinsTotal = ?, flagMinutes = ?, updatedAt = datetime('now') WHERE id = 'default'`,
      [nextEnabled, nextStart, nextEnd, nextDecor, nextTotal, nextFlagMinutes]
    );
    res.json({ success: true, data: getSettingsRow() });
  } catch (error) {
    console.error('updateNy2027Settings error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админ: перезапуск — новый раунд, прогресс игроков обнуляется */
export const restartNy2027 = (req: AuthRequest, res: Response) => {
  try {
    getSettingsRow();
    run(`UPDATE ny2027_settings SET round = round + 1, updatedAt = datetime('now') WHERE id = 'default'`);
    res.json({ success: true, data: { round: getSettingsRow().round } });
  } catch (error) {
    console.error('restartNy2027 error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админ: очистить таблицу результатов */
export const clearNy2027Results = (req: AuthRequest, res: Response) => {
  try {
    run('DELETE FROM ny2027_results');
    res.json({ success: true });
  } catch (error) {
    console.error('clearNy2027Results error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
