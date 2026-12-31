import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import contentRoutes from '../routes/content';
import converterRoutes from '../routes/converter';
import collageRoutes from '../routes/collage';
import dashboardRoutes from '../routes/dashboard';
import notificationRoutes from '../routes/notifications';
import feedbackRoutes from '../routes/feedback';
import sessionsRoutes from '../routes/sessions';
import { errorHandler } from '../middleware/errorHandler';

const SUPER_ID = 'rem-super-id';
const BOSS_ID = 'rem-boss-id';
const INFO1_ID = 'rem-info1-id';
const INFO2_ID = 'rem-info2-id';
const TOUR_ID = 'rem-tour-id';

const app = express();
app.use(express.json());
app.use('/api/content', contentRoutes);
app.use('/api/converter', converterRoutes);
app.use('/api/collage', collageRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use(errorHandler);

function tok(id: string, username: string, role: string) {
  return generateToken({ id, username, role, roles: [role] });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  run(`CREATE TABLE IF NOT EXISTS conv_history (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    toolId TEXT NOT NULL,
    fileName TEXT NOT NULL,
    origName TEXT NOT NULL,
    size INTEGER DEFAULT 0,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    title TEXT NOT NULL,
    body TEXT DEFAULT '',
    link TEXT DEFAULT '',
    relatedId TEXT,
    senderId TEXT,
    isRead INTEGER DEFAULT 0,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS feedback_messages (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userName TEXT,
    message TEXT,
    page TEXT DEFAULT '',
    status TEXT DEFAULT 'new',
    resolvedAt TEXT,
    resolvedBy TEXT,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS collage_projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    ownerId TEXT,
    ownerName TEXT DEFAULT '',
    pageCount INTEGER DEFAULT 1,
    pagesJson TEXT NOT NULL DEFAULT '[]',
    imagesJson TEXT NOT NULL DEFAULT '[]',
    versionsJson TEXT NOT NULL DEFAULT '[]',
    createdAt TEXT DEFAULT (datetime('now')),
    updatedAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS content_comments (
    id TEXT PRIMARY KEY,
    postId TEXT NOT NULL,
    authorId TEXT NOT NULL,
    content TEXT NOT NULL,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run('CREATE TABLE IF NOT EXISTS surveys (id TEXT PRIMARY KEY, name TEXT)', [], true);
  run('CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, title TEXT)', [], true);
  run('ALTER TABLE content_posts ADD COLUMN platforms TEXT', [], true);
  run('ALTER TABLE content_posts ADD COLUMN scheduledAt TEXT', [], true);
  run('ALTER TABLE content_posts ADD COLUMN approvedAt TEXT', [], true);
  run('ALTER TABLE content_posts ADD COLUMN finalizedAt TEXT', [], true);
  run('ALTER TABLE content_posts ADD COLUMN rejectionReason TEXT DEFAULT ""', [], true);
  run('ALTER TABLE content_posts ADD COLUMN thumbnailUrl TEXT', [], true);
  run('ALTER TABLE content_posts ADD COLUMN publishedDate TEXT', [], true);
  run('ALTER TABLE notifications ADD COLUMN isRead INTEGER DEFAULT 0', [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  for (const [id, u, r] of [
    [SUPER_ID, 'remsuper', 'super_admin'],
    [BOSS_ID, 'remboss', 'руководитель'],
    [INFO1_ID, 'reminfo1', 'информационный'],
    [INFO2_ID, 'reminfo2', 'информационный'],
    [TOUR_ID, 'remtour', 'туризм'],
  ]) {
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, u, hash, `${u}@test.local`, u, r, r],
    );
  }
});

describe('Content plan RBAC, publishedDate & comment permissions', () => {
  it('enforces туризм read-only, preserves publishedDate on re-save, resets on draft, validates comment postId & allows руководитель delete', async () => {
    const infoTok = tok(INFO1_ID, 'reminfo1', 'информационный');
    const tourTok = tok(TOUR_ID, 'remtour', 'туризм');
    const bossTok = tok(BOSS_ID, 'remboss', 'руководитель');

    expect((await request(app).get('/api/content').set('Authorization', `Bearer ${tourTok}`)).status).toBe(200);
    expect((await request(app).post('/api/content').set('Authorization', `Bearer ${tourTok}`).send({ title: 'Blocked' })).status).toBe(403);

    const postId = uuidv4();
    run(
      `INSERT INTO content_posts (id, title, content, platform, platforms, status, authorId) VALUES (?, 'Пост 1', 'Текст', 'telegram', '["telegram"]', 'черновик', ?)`,
      [postId, INFO1_ID],
    );

    const pub = await request(app).post(`/api/content/${postId}/publish`).set('Authorization', `Bearer ${infoTok}`);
    expect(pub.status).toBe(200);
    const pubDate1 = get('SELECT publishedDate FROM content_posts WHERE id = ?', [postId])?.publishedDate;
    expect(pubDate1).toBeTruthy();

    const reSave = await request(app)
      .put(`/api/content/${postId}`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ title: 'Пост 1 (ред.)', status: 'опубликован' });
    expect(reSave.status).toBe(200);
    const pubDate2 = get('SELECT publishedDate FROM content_posts WHERE id = ?', [postId])?.publishedDate;
    expect(pubDate2).toBe(pubDate1);

    await request(app)
      .put(`/api/content/${postId}`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ status: 'черновик' });
    expect(get('SELECT publishedDate FROM content_posts WHERE id = ?', [postId])?.publishedDate).toBeNull();

    const badComment = await request(app)
      .post(`/api/content/${uuidv4()}/comments`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ content: 'Привет' });
    expect(badComment.status).toBe(404);

    const okComment = await request(app)
      .post(`/api/content/${postId}/comments`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ content: 'Хороший пост' });
    expect(okComment.status).toBe(201);
    const commentId = okComment.body.data.id;

    const bossDelComment = await request(app)
      .delete(`/api/content/comments/${commentId}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(bossDelComment.status).toBe(200);
  });
});

describe('Converter history (.docx/.pptx + ownership) & Collage (JSON validation + RBAC)', () => {
  it('accepts .docx/.pptx history uploads and blocks another user from downloading it', async () => {
    const info1Tok = tok(INFO1_ID, 'reminfo1', 'информационный');
    const info2Tok = tok(INFO2_ID, 'reminfo2', 'информационный');

    const upDocx = await request(app)
      .post('/api/converter/history')
      .set('Authorization', `Bearer ${info1Tok}`)
      .field('toolId', 'pdf-to-docx')
      .field('origName', 'отчёт.docx')
      .attach('file', Buffer.from('PK-fake-docx-bytes'), 'result.docx');
    expect(upDocx.status).toBe(200);
    const histId = upDocx.body.data.id;

    const ownDl = await request(app)
      .get(`/api/converter/history/${histId}`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(ownDl.status).toBe(200);

    const otherDl = await request(app)
      .get(`/api/converter/history/${histId}`)
      .set('Authorization', `Bearer ${info2Tok}`);
    expect(otherDl.status).toBe(404);
  });

  it('validates invalid pagesJson in collage with 400 and restricts deleteProject to managers', async () => {
    const bossTok = tok(BOSS_ID, 'remboss', 'руководитель');
    const tourTok = tok(TOUR_ID, 'remtour', 'туризм');

    const badJson = await request(app)
      .post('/api/collage/projects')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ name: 'Коллаж', pagesJson: '{bad json' });
    expect(badJson.status).toBe(400);

    const created = await request(app)
      .post('/api/collage/projects')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ name: 'Коллаж 1', pagesJson: '[]', images: [] });
    expect([200, 201]).toContain(created.status);
    const cid = created.body.data.id;

    const tourDel = await request(app)
      .delete(`/api/collage/projects/${cid}`)
      .set('Authorization', `Bearer ${tourTok}`);
    expect(tourDel.status).toBe(403);

    const bossDel = await request(app)
      .delete(`/api/collage/projects/${cid}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(bossDel.status).toBe(200);
  });
});

describe('Backups traversal guard, Notifications isolation, Feedback & Sessions revoke RBAC', () => {
  it('rejects invalid backup filename, isolates notifications per user, enforces feedback & session RBAC', async () => {
    const superTok = tok(SUPER_ID, 'remsuper', 'super_admin');
    const bossTok = tok(BOSS_ID, 'remboss', 'руководитель');
    const info1Tok = tok(INFO1_ID, 'reminfo1', 'информационный');
    const info2Tok = tok(INFO2_ID, 'reminfo2', 'информационный');

    const badBackup = await request(app)
      .get('/api/dashboard/backups/not-a-db.txt')
      .set('Authorization', `Bearer ${superTok}`);
    expect(badBackup.status).toBe(400);

    expect((await request(app).get('/api/dashboard/health').set('Authorization', `Bearer ${bossTok}`)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/activity').set('Authorization', `Bearer ${bossTok}`)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/health').set('Authorization', `Bearer ${superTok}`)).status).toBe(200);

    const notifId = uuidv4();
    run(`INSERT INTO notifications (id, userId, type, title, isRead) VALUES (?, ?, 'info', 'Личное', 0)`, [notifId, INFO1_ID]);
    const list2 = await request(app).get('/api/notifications').set('Authorization', `Bearer ${info2Tok}`);
    expect(list2.body.data).toHaveLength(0);
    await request(app).put(`/api/notifications/${notifId}/read`).set('Authorization', `Bearer ${info2Tok}`);
    expect(get('SELECT isRead FROM notifications WHERE id = ?', [notifId])?.isRead).toBe(0);
    await request(app).put(`/api/notifications/${notifId}/read`).set('Authorization', `Bearer ${info1Tok}`);
    expect(get('SELECT isRead FROM notifications WHERE id = ?', [notifId])?.isRead).toBe(1);

    const fb = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ message: 'Тестовый баг-репорт' });
    expect([200, 201]).toContain(fb.status);
    const fbId = fb.body.data?.id || get('SELECT id FROM feedback_messages LIMIT 1')?.id;
    expect(fbId).toBeTruthy();

    const bossResolveFb = await request(app)
      .post(`/api/feedback/${fbId}/resolve`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(bossResolveFb.status).toBe(403);

    const superResolveFb = await request(app)
      .post(`/api/feedback/${fbId}/resolve`)
      .set('Authorization', `Bearer ${superTok}`);
    expect(superResolveFb.status).toBe(200);

    const foreignSessId = uuidv4();
    run(
      `INSERT INTO user_sessions (id, userId, deviceLabel) VALUES (?, ?, 'Other PC')`,
      [foreignSessId, INFO2_ID],
    );
    const foreignRevoke = await request(app)
      .delete(`/api/sessions/${foreignSessId}`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(foreignRevoke.status).toBe(403);
  });
});
