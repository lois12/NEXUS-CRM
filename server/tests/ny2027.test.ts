import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestDb } from './helpers/testDb';
import { run } from '../db/database';
import {
  flagReasonFor,
  issueRunToken,
  verifyRunToken,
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

/** отправка с валидным токеном и коротким «прохождением» */
function submitOk(body: Record<string, unknown>) {
  return submit({ ...body, ...issueRunToken(), durationMs: 1000 });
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
      finishedAt TEXT,
      tokenIssuedAt TEXT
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

describe('run token: подпись и проверка', () => {
  it('выдаёт и принимает свой токен', () => {
    const { token, issuedAt } = issueRunToken();
    const v = verifyRunToken(token);
    expect(v).not.toBeNull();
    expect(v!.issuedAt).toBe(issuedAt);
  });

  it('отклоняет подделанный токен', () => {
    const { token } = issueRunToken();
    const tampered = token.slice(0, -2) + (token.slice(-2) === 'AA' ? 'BB' : 'AA');
    expect(verifyRunToken(tampered)).toBeNull();
  });

  it('отклоняет мусор вместо токена', () => {
    expect(verifyRunToken('')).toBeNull();
    expect(verifyRunToken('v1.123.abc')).toBeNull();
    expect(verifyRunToken(null)).toBeNull();
  });

  it('отклоняет токен из будущего', () => {
    const { token } = issueRunToken(Date.now() + 10 * 60000);
    expect(verifyRunToken(token)).toBeNull();
  });

  it('отклоняет протухший токен', () => {
    const { token } = issueRunToken(Date.now() - 86400000 * 31);
    expect(verifyRunToken(token)).toBeNull();
  });
});

describe('submitNy2027Result: токен обязателен', () => {
  it('отклоняет результат без токена', () => {
    const res = submit({ name: 'БезТокена', phone: '79001110001', score: 10, durationMs: 1000 });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('NEED_TOKEN');
  });

  it('отклоняет подделанный токен', () => {
    const res = submit({ name: 'Фальшивка', phone: '79001110002', score: 10, durationMs: 1000, token: 'v1.1.abcdefabcdefab.FAKE' });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('NEED_TOKEN');
  });

  it('принимает результат с валидным токеном', () => {
    const res = submitOk({ name: 'ЧестныйИгрок', phone: '79001110003', score: 10 });
    expect(res.statusCode).toBe(201);
  });

  it('отклоняет заявленное время длиннее реального', () => {
    const { token } = issueRunToken();
    const res = submit({
      name: 'Скороспел',
      phone: '79001110004',
      score: 10,
      durationMs: 2 * 3600000, // «два часа», хотя токен только что выдан
      token,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('TIME_MISMATCH');
  });
});

describe('flagReasonFor', () => {
  it('помечает счёт больше лимита', () => {
    expect(flagReasonFor({ score: 12000, durationMs: 3600000, tokenIssuedAt: 'x' }, 10000, 30)).toBe('счёт больше лимита');
  });

  it('помечает полный сбор быстрее порога', () => {
    const reason = flagReasonFor({ score: 10000, durationMs: 10 * 60000, tokenIssuedAt: 'x' }, 10000, 30);
    expect(reason).toContain('полный сбор');
    expect(reason).toContain('10 мин');
  });

  it('помечает по реальному времени токена, даже если заявлено больше', () => {
    const now = Date.now();
    const reason = flagReasonFor(
      {
        score: 10000,
        durationMs: 2 * 3600000, // заявлено 2 часа
        tokenIssuedAt: new Date(now - 5 * 60000).toISOString(), // реально 5 минут
        submittedAt: new Date(now).toISOString(),
      },
      10000,
      30
    );
    expect(reason).toContain('полный сбор');
    expect(reason).toContain('5 мин');
  });

  it('не помечает полный сбор медленнее порога', () => {
    expect(flagReasonFor({ score: 10000, durationMs: 2 * 3600000, tokenIssuedAt: 'x' }, 10000, 30)).toBeNull();
  });

  it('не помечает неполный сбор', () => {
    expect(flagReasonFor({ score: 500, durationMs: 60000, tokenIssuedAt: 'x' }, 10000, 30)).toBeNull();
  });

  it('помечает строки без подтверждённого времени', () => {
    expect(flagReasonFor({ score: 500, durationMs: 3600000, tokenIssuedAt: null }, 10000, 30)).toBe('время не подтверждено');
    expect(flagReasonFor({ score: 10000, durationMs: null, tokenIssuedAt: null }, 10000, 30)).toBe('время не подтверждено');
  });
});

describe('listNy2027Results: пометка в выдаче', () => {
  it('добавляет flag к подозрительным строкам', () => {
    submitOk({ name: 'Легаси', phone: '79001112233', score: 2027 }); // durationMs 1000ms — быстрый полный сбор
    submitOk({ name: 'Честный', phone: '79001112244', score: 500 });

    // строка без токена (как будто из старой версии)
    run(
      `INSERT INTO ny2027_results (id, name, phone, score, durationMs) VALUES ('legacy-1', 'Старый', '79001112255', 100, 60000)`,
      [],
      true
    );

    const res = mockRes();
    listNy2027Results({} as any, res);

    expect(res.statusCode).toBe(200);
    const byName: Record<string, any> = {};
    for (const r of res.body.data) byName[r.name] = r;

    expect(byName['Легаси'].flag).toContain('полный сбор');
    expect(byName['Честный'].flag).toBeNull();
    expect(byName['Старый'].flag).toBe('время не подтверждено');
  });

  it('учитывает настройки total и flagMinutes', () => {
    const saveRes = mockRes();
    updateNy2027Settings({ body: { total: 100, flagMinutes: 10 } } as any, saveRes);
    expect(saveRes.statusCode).toBe(200);

    submitOk({ name: 'Спринтер', phone: '79001112266', score: 100 }); // 1 сек при пороге 10 мин

    const res = mockRes();
    listNy2027Results({} as any, res);
    const byName: Record<string, any> = {};
    for (const r of res.body.data) byName[r.name] = r;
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
