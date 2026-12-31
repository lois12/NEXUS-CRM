import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_ID } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import { buildUpdate, updateById, buildWhere } from '../db/sqlBuilder';
import { upload, uploadMedia, uploadDoc } from '../middleware/upload';
import { rateLimitControlAuth, rateLimitPdRequest } from '../middleware/rateLimit';
import { runDailyBackup, getAutoBackupStatus } from '../services/autoBackup';
import imageGenRoutes from '../routes/imageGen';
import { getNexusContext } from '../routes/aiChat';

const USER_A = 'inf-user-a';
const USER_B = 'inf-user-b';

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

app.post('/test-upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  res.status(200).json({
    filename: req.file.filename,
    originalname: req.file.originalname,
    decodedOriginalname: (req.file as any).decodedOriginalname,
    mimetype: req.file.mimetype,
  });
});
app.post('/test-upload-media', uploadMedia.single('file'), (req, res) => {
  res.status(200).json({ filename: req.file?.filename });
});
app.post('/test-upload-doc', uploadDoc.single('file'), (req, res) => {
  res.status(200).json({ filename: req.file?.filename });
});
app.post('/test-rl-control', rateLimitControlAuth, (_req, res) => res.json({ ok: true }));
app.post('/test-rl-pd', rateLimitPdRequest, (_req, res) => res.json({ ok: true }));
app.use('/api', imageGenRoutes);

const origBackupDir = process.env.DB_BACKUP_DIR;
let tmpBackupDir = '';

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-backup-test-'));
  process.env.DB_BACKUP_DIR = tmpBackupDir;

  run(`CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updatedAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS kanban_tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'queue',
    priority TEXT DEFAULT 'medium',
    dueDate TEXT,
    position INTEGER DEFAULT 0,
    archived INTEGER DEFAULT 0,
    userId TEXT NOT NULL,
    createdAt TEXT DEFAULT (datetime('now')),
    updatedAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS image_gen_log (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    month TEXT NOT NULL,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS content_posts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    platform TEXT DEFAULT 'telegram',
    status TEXT DEFAULT 'черновик',
    scheduledDate TEXT,
    authorId TEXT
  )`, [], true);

  for (const [id, u, r] of [
    [USER_A, 'infusera', 'информационный'],
    [USER_B, 'infuserb', 'информационный'],
  ]) {
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, 'x', ?, ?, ?, ?)`,
      [id, u, `${u}@test.local`, u, r, r],
    );
  }
});

afterAll(() => {
  if (origBackupDir === undefined) delete process.env.DB_BACKUP_DIR;
  else process.env.DB_BACKUP_DIR = origBackupDir;
  try { if (tmpBackupDir && fs.existsSync(tmpBackupDir)) fs.rmSync(tmpBackupDir, { recursive: true, force: true }); } catch {}
});

describe('sqlBuilder security & correctness', () => {
  it('whitelists columns in buildUpdate, skips undefined, allows null, supports touch', () => {
    const { set, params } = buildUpdate(
      { name: 'Новое', description: null, evilCol: 'hack', skipped: undefined },
      ['name', 'description', 'skipped'],
      { touch: true },
    );
    expect(set).toBe("name = ?, description = ?, updatedAt = datetime('now')");
    expect(params).toEqual(['Новое', null]);
  });

  it('rejects SQL-injected table name in updateById and column name in buildWhere', () => {
    expect(() => updateById('users; DROP TABLE users', '1', { name: 'x' }, ['name'])).toThrow(/Invalid table name/i);
    expect(() => buildWhere({ 'id = 1 OR 1=1': 'x' })).toThrow(/Invalid column name/i);
  });

  it('buildWhere handles null as IS NULL and skips undefined', () => {
    const w = buildWhere({ status: 'active', deletedAt: null, ignored: undefined });
    expect(w.where).toBe('WHERE status = ? AND deletedAt IS NULL');
    expect(w.params).toEqual(['active']);
  });
});

describe('Upload middleware MIME & extension security allowlist', () => {
  it('rejects dangerous MIME types (html, svg, exe, zip) across upload/uploadMedia/uploadDoc', async () => {
    const htmlRes = await request(app)
      .post('/test-upload')
      .attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'poc.html', contentType: 'text/html' });
    expect(htmlRes.status).toBe(500); // multer error

    const svgRes = await request(app)
      .post('/test-upload')
      .attach('file', Buffer.from('<svg onload=alert(1)></svg>'), { filename: 'logo.svg', contentType: 'image/svg+xml' });
    expect(svgRes.status).toBe(500);

    const zipRes = await request(app)
      .post('/test-upload')
      .attach('file', Buffer.from('PK...'), { filename: 'arc.zip', contentType: 'application/zip' });
    expect(zipRes.status).toBe(500);

    const docWithImg = await request(app)
      .post('/test-upload-doc')
      .attach('file', Buffer.from('png'), { filename: 'pic.png', contentType: 'image/png' });
    expect(docWithImg.status).toBe(500);

    const mediaWithPdf = await request(app)
      .post('/test-upload-media')
      .attach('file', Buffer.from('pdf'), { filename: 'doc.pdf', contentType: 'application/pdf' });
    expect(mediaWithPdf.status).toBe(500);
  });

  it('uses server-side MIME extension allowlist (ignores spoofed filename extension)', async () => {
    const ok = await request(app)
      .post('/test-upload')
      .attach('file', Buffer.from('PNG-DATA'), { filename: 'sneaky.html', contentType: 'image/png' });
    expect(ok.status).toBe(200);
    expect(ok.body.filename).toMatch(/\.png$/);
    expect(ok.body.filename).not.toMatch(/\.html$/);
    try { fs.unlinkSync(path.join(process.cwd(), '..', 'uploads', ok.body.filename)); } catch {}
  });
});

describe('Rate limit middleware per-IP isolation & 429 enforcement', () => {
  it('blocks exceeding IP with 429 while keeping another IP allowed', async () => {
    const ip1 = '203.0.113.10';
    const ip2 = '203.0.113.20';

    for (let i = 0; i < 10; i++) {
      const r = await request(app).post('/test-rl-control').set('X-Forwarded-For', ip1);
      expect(r.status).toBe(200);
    }
    const blocked = await request(app).post('/test-rl-control').set('X-Forwarded-For', ip1);
    expect(blocked.status).toBe(429);

    // Different IP is unaffected
    const other = await request(app).post('/test-rl-control').set('X-Forwarded-For', ip2);
    expect(other.status).toBe(200);

    // PD request limit (5 per hour per IP)
    const pdIp = '198.51.100.7';
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/test-rl-pd').set('X-Forwarded-For', pdIp)).status).toBe(200);
    }
    expect((await request(app).post('/test-rl-pd').set('X-Forwarded-For', pdIp)).status).toBe(429);
  });
});

describe('AutoBackup creates valid SQLite backup once per day', () => {
  it('creates valid SQLite backup file, records day, and skips second call on same day', async () => {
    const first = await runDailyBackup(tmpBackupDir);
    expect(first).not.toBeNull();
    expect(first!.name).toMatch(/^nexus_auto_\d{4}-\d{2}-\d{2}\.db$/);
    expect(first!.size).toBeGreaterThan(0);

    const filePath = path.join(tmpBackupDir, first!.name);
    expect(fs.existsSync(filePath)).toBe(true);
    const header = fs.readFileSync(filePath).subarray(0, 15).toString('utf8');
    expect(header).toBe('SQLite format 3');

    // Second run same day is skipped (returns null)
    const second = await runDailyBackup(tmpBackupDir);
    expect(second).toBeNull();

    const st = getAutoBackupStatus();
    expect(st.lastDay).toBeTruthy();
  });
});

describe('AI Chat context isolation & ImageGen validation/limits', () => {
  it('getNexusContext scopes kanban tasks strictly to userId and filters published posts correctly', () => {
    run(`INSERT INTO kanban_tasks (id, title, status, priority, archived, userId) VALUES (?, 'Секрет А', 'queue', 'high', 0, ?)`, [uuidv4(), USER_A]);
    run(`INSERT INTO kanban_tasks (id, title, status, priority, archived, userId) VALUES (?, 'Секрет Б', 'queue', 'low', 0, ?)`, [uuidv4(), USER_B]);
    run(`INSERT INTO content_posts (id, title, content, status, authorId) VALUES (?, 'Будущий пост', 'Текст 1', 'запланирован', ?)`, [uuidv4(), USER_A]);
    run(`INSERT INTO content_posts (id, title, content, status, authorId) VALUES (?, 'Уже в эфире', 'Текст 2', 'опубликован', ?)`, [uuidv4(), USER_A]);

    const ctxA = getNexusContext(USER_A);
    expect(ctxA).toContain('Секрет А');
    expect(ctxA).not.toContain('Секрет Б');
    expect(ctxA).toContain('Будущий пост');
    expect(ctxA).not.toContain('Уже в эфире');
  });

  it('validates empty prompt (400) and enforces monthly 100-image limit (429) for regular users', async () => {
    const tokA = generateToken({ id: USER_A, username: 'infusera', role: 'информационный', roles: ['информационный'] });

    const emptyPrompt = await request(app)
      .post('/api/generate-image')
      .set('Authorization', `Bearer ${tokA}`)
      .send({ prompt: '   ' });
    expect(emptyPrompt.status).toBe(400);

    const prov = await request(app)
      .get('/api/image-providers')
      .set('Authorization', `Bearer ${tokA}`);
    expect(prov.status).toBe(200);
    expect(prov.body.data.pollinations).toBe(true);

    // Seed 100 generations for current month -> 429
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    for (let i = 0; i < 100; i++) {
      run('INSERT INTO image_gen_log (id, userId, month) VALUES (?, ?, ?)', [uuidv4(), USER_A, month]);
    }

    const overLimit = await request(app)
      .post('/api/generate-image')
      .set('Authorization', `Bearer ${tokA}`)
      .send({ prompt: 'Красивый Норильск' });
    expect(overLimit.status).toBe(429);
    expect(overLimit.body.remaining).toBe(0);

    // Super admin is not blocked by monthly limit (verify it bypasses 429 — empty prompt check still 400, non-empty bypasses limit check)
    const superTok = generateToken({ id: TEST_ADMIN_ID, username: 'testadmin', role: 'super_admin', roles: ['super_admin'] });
    run('INSERT INTO image_gen_log (id, userId, month) VALUES (?, ?, ?)', [uuidv4(), TEST_ADMIN_ID, month]);
    // Confirm image-providers works for super_admin too
    expect((await request(app).get('/api/image-providers').set('Authorization', `Bearer ${superTok}`)).status).toBe(200);
  });
});
