import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestDb } from './helpers/testDb';
import { run, get } from '../db/database';
import {
  flagReasonFor,
  submitNy2027Result,
  listNy2027Results,
  updateNy2027Settings,
} from '../controllers/ny2027Controller';

function mockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function submit(body: Record<string, unknown>) {
  const req: any = {
    body,
    ip: '127.0.0.1',
    headers: { 'user-agent': 'test' },
  };
  const res = mockRes();
  submitNy2027Result(req, res);
  return res;
}

beforeAll(() => {
  setupTestDb();
  run(
    `CREATE TABLE IF NOT EXISTS ny2027_results (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      submittedAt TEXT DEFAULT (datetime('now')),
      ip TEXT DEFAULT '',
      userAgent TEXT DEFAULT '',
      durationMs INTEGER,
      startedAt TEXT,
      finishedAt TEXT
    )`,
    [],
    true
  );
  run('CREATE UNIQUE INDEX IF NOT EXISTS idx_ny2027_phone ON ny2027_results(phone)', [], true);
  run(
    `CREATE TABLE IF NOT EXISTS ny2027_settings (
      id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      startsAt TEXT,
      endsAt TEXT,
      round INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT DEFAULT (datetime('now')),
      decor TEXT,
      mandarinsTotal INTEGER,
      flagMinutes INTEGER
    )`,
    [],
    true
  );
});

describe('flagReasonFor', () => {
  it('помечает счёт больше лимита', () => {
    expect(flagReasonFor({ score: 12000, durationMs: 3600000 }, 10000, 30)).toBe('счёт больше лимита');
  });

  it('помечает полный сбор быстрее порога', () => {
    const reason = flagReasonFor({ score: 10000, durationMs: 10 * 60000 }, 10000, 30);
    expect(reason).toContain('полный сбор');
    expect(reason).toContain('10 мин');
  });

  it('не помечает полный сбор медленнее порога', () => {
    expect(flagReasonFor({ score: 10000, durationMs: 2 * 3600000 }, 10000, 30)).toBeNull();
  });

  it('не помечает неполный сбор', () => {
    expect(flagReasonFor({ score: 500, durationMs: 60000 }, 10000, 30)).toBeNull();
  });

  it('не помечает строки без времени прохождения', () => {
    expect(flagReasonFor({ score: 10000, durationMs: null }, 10000, 30)).toBeNull();
  });
});

describe('listNy2027Results: пометка в выдаче', () => {
  it('добавляет flag к подозрительным строкам', () => {
    submit({ name: 'Быстрый', phone: '79001112233', score: 2027, durationMs: 5 * 60000 });
    submit({ name: 'Честный', phone: '79001112244', score: 2027, durationMs: 2 * 3600000 });
    submit({ name: 'Частичный', phone: '79001112255', score: 500, durationMs: 60000 });

    const req: any = {};
    const res = mockRes();
    listNy2027Results(req, res);

    expect(res.statusCode).toBe(200);
    const byName: Record<string, any> = {};
    for (const r of res.body.data) byName[r.name] = r;

    expect(byName['Быстрый'].flag).toContain('полный сбор');
    expect(byName['Честный'].flag).toBeNull();
    expect(byName['Частичный'].flag).toBeNull();
  });

  it('учитывает настройки total и flagMinutes', () => {
    const saveRes = mockRes();
    updateNy2027Settings(
      { body: { total: 100, flagMinutes: 10 } } as any,
      saveRes
    );
    expect(saveRes.statusCode).toBe(200);

    submit({ name: 'Ловкач', phone: '79001112266', score: 100, durationMs: 15 * 60000 });
    submit({ name: 'Спринтер', phone: '79001112277', score: 100, durationMs: 5 * 60000 });

    const res = mockRes();
    listNy2027Results({} as any, res);

    const byName: Record<string, any> = {};
    for (const r of res.body.data) byName[r.name] = r;
    expect(byName['Ловкач'].flag).toBeNull();
    expect(byName['Спринтер'].flag).toContain('полный сбор');
  });

  it('отклоняет некорректный порог', () => {
    const res = mockRes();
    updateNy2027Settings({ body: { flagMinutes: 0 } } as any, res);
    expect(res.statusCode).toBe(400);

    const res2 = mockRes();
    updateNy2027Settings({ body: { flagMinutes: 2000 } } as any, res2);
    expect(res2.statusCode).toBe(400);
  });
});
