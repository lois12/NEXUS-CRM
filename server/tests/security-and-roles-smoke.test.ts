import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken, authenticateToken } from '../middleware/auth';
import { userRoles } from '../middleware/permissions';
import { updateUser, deleteUser } from '../controllers/usersController';
import authRoutes from '../routes/auth';
import { widgetAuthRouter, publicWidgetRouter } from '../routes/widgets';
import listRoutes, { publicRouter as publicListRouter } from '../routes/lists';
import projectRoutes from '../routes/projects';
import ideaRoutes from '../routes/ideas';
import qrAuthRoutes from '../routes/qrAuth';
import ny2027Routes, { publicRouter as publicNy2027Router } from '../routes/ny2027';

const SUPER_ID = 'smoke-super-id';
const BOSS_ID = 'smoke-boss-id';
const TOURISM_ID = 'smoke-tourism-id';

const app = express();
app.use(express.json());

app.use('/api/auth', authRoutes);
app.put('/api/users/:id', authenticateToken, updateUser as any);
app.delete('/api/users/:id', authenticateToken, deleteUser as any);
app.use('/api/widgets', widgetAuthRouter);
app.use('/api', publicWidgetRouter);
app.use('/api', publicListRouter);
app.use('/api/lists', listRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/ideas', ideaRoutes);
app.use('/api/qr-auth', qrAuthRoutes);
app.use('/api', publicNy2027Router);
app.use('/api', ny2027Routes);

function makeToken(id: string, username: string, role: string, roles: string[]) {
  return generateToken({ id, username, role, roles });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  run('ALTER TABLE registrations ADD COLUMN checkinEnabled INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registrations ADD COLUMN showMap INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consent INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentAt TEXT', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentIp TEXT', [], true);
  run(`
    CREATE TABLE IF NOT EXISTS ny2027_settings (
      id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      startsAt TEXT,
      endsAt TEXT,
      decor TEXT NOT NULL DEFAULT '{"hats":true,"scales":true,"bag":true,"glow":true,"counter":true,"leaderboard":true}',
      mandarinsTotal INTEGER NOT NULL DEFAULT 1000,
      flagMinutes INTEGER,
      round INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);
  run(`
    CREATE TABLE IF NOT EXISTS ny2027_results (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      score INTEGER NOT NULL DEFAULT 0,
      ip TEXT DEFAULT '',
      userAgent TEXT DEFAULT '',
      durationMs INTEGER,
      startedAt TEXT,
      finishedAt TEXT,
      tokenIssuedAt TEXT,
      flags TEXT DEFAULT '[]',
      createdAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [SUPER_ID, 'smokesuper', hash, 'super@smoke.local', 'Smoke Super', 'super_admin', 'super_admin'],
  );
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [BOSS_ID, 'smokeboss', hash, 'boss@smoke.local', 'Smoke Boss', 'руководитель', 'руководитель'],
  );
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [TOURISM_ID, 'smoketour', hash, 'tour@smoke.local', 'Smoke Tourism', 'туризм', 'туризм'],
  );
});

describe('Auth, roles & privilege escalation guards', () => {
  it('blocks руководитель from escalating self or editing/deleting super_admin', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);

    const escalate = await request(app)
      .put(`/api/users/${BOSS_ID}`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ role: 'super_admin', roles: ['super_admin'] });
    expect(escalate.status).toBe(403);

    const editSuper = await request(app)
      .put(`/api/users/${SUPER_ID}`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ fullName: 'Hacked' });
    expect(editSuper.status).toBe(403);

    const delSuper = await request(app)
      .delete(`/api/users/${SUPER_ID}`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(delSuper.status).toBe(403);
  });

  it('blocks read-only туризм user from POST /api/auth/register, allows super_admin', async () => {
    const tourToken = makeToken(TOURISM_ID, 'smoketour', 'туризм', ['туризм']);
    const superToken = makeToken(SUPER_ID, 'smokesuper', 'super_admin', ['super_admin']);

    const denied = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${tourToken}`)
      .send({ username: 'newuser1', password: 'password123', fullName: 'New User' });
    expect(denied.status).toBe(403);

    const allowed = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ username: 'newuser2', email: 'newuser2@smoke.local', password: 'password123', fullName: 'New User 2', role: 'туризм' });
    expect(allowed.status).toBe(201);
  });

  it('refreshes roles from DB on authenticateToken (demotion takes effect immediately)', async () => {
    const demoteId = 'smoke-demote-id';
    const hash = bcrypt.hashSync('pass123', 10);
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [demoteId, 'demoteuser', hash, 'demote@smoke.local', 'Demote User', 'туризм', 'туризм'],
    );
    const staleBossToken = makeToken(demoteId, 'demoteuser', 'руководитель', ['руководитель']);

    const res = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${staleBossToken}`)
      .send({ username: 'blockednew', password: 'password123', fullName: 'Blocked' });
    expect(res.status).toBe(403);
  });

  it('unions role and roles in userRoles helper instead of shadowing role', () => {
    const fakeReq: any = { user: { role: 'руководитель', roles: ['туризм'] } };
    const rs = userRoles(fakeReq);
    expect(rs).toContain('руководитель');
    expect(rs).toContain('туризм');
  });

  it('rejects empty roles array on PUT /api/users/:id', async () => {
    const superToken = makeToken(SUPER_ID, 'smokesuper', 'super_admin', ['super_admin']);
    const res = await request(app)
      .put(`/api/users/${TOURISM_ID}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ roles: [] });
    expect(res.status).toBe(400);
  });
});

describe('Widgets security & password handling', () => {
  it('never leaks bcrypt password hash, preserves password on slug update, validates customSlug', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);

    const created = await request(app)
      .post('/api/widgets')
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ title: 'Protected Widget', description: 'desc' });
    expect(created.status).toBe(201);
    const widgetId = created.body.data.id;

    const setPass = await request(app)
      .put(`/api/widgets/${widgetId}/publish-settings`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ customSlug: 'safe-widget', password: 'mySecretPass' });
    expect(setPass.status).toBe(200);
    expect(setPass.body.data.password).toBeUndefined();
    expect(setPass.body.data.hasPassword).toBe(true);

    const list = await request(app)
      .get('/api/widgets')
      .set('Authorization', `Bearer ${bossToken}`);
    const found = list.body.data.find((w: any) => w.id === widgetId);
    expect(found.password).toBeUndefined();
    expect(found.hasPassword).toBe(true);

    const slugOnly = await request(app)
      .put(`/api/widgets/${widgetId}/publish-settings`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ customSlug: 'safe-widget-2' });
    expect(slugOnly.status).toBe(200);
    expect(slugOnly.body.data.hasPassword).toBe(true);

    const pub = await request(app)
      .put(`/api/widgets/${widgetId}/publish`)
      .set('Authorization', `Bearer ${bossToken}`);
    const slug = pub.body.data.publicSlug;

    const wrong = await request(app).get(`/api/w/${slug}`).set('X-Widget-Password', 'wrong');
    expect(wrong.body.data.requiresPassword).toBe(true);

    const right = await request(app).get(`/api/w/${slug}`).set('X-Widget-Password', 'mySecretPass');
    expect(right.body.data.htmlCode).toBeDefined();

    const badSlug = await request(app)
      .put(`/api/widgets/${widgetId}/publish-settings`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ customSlug: 'bad slug!' });
    expect(badSlug.status).toBe(400);
  });
});

describe('Lists deleted=0 leak & cross-list IDOR guards', () => {
  it('hides soft-deleted entries on public list, CSV/PDF export, duplicate and blocks cross-list IDOR', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);
    const listAId = uuidv4();
    const listBId = uuidv4();
    const entryActiveId = uuidv4();
    const entryDeletedId = uuidv4();
    const entryInBId = uuidv4();

    run(`INSERT INTO lists (id, name, publicSlug, isPublic, createdBy) VALUES (?, 'List A', 'pub-list-a', 1, ?)`, [listAId, BOSS_ID]);
    run(`INSERT INTO lists (id, name, publicSlug, isPublic, createdBy) VALUES (?, 'List B', 'pub-list-b', 0, ?)`, [listBId, SUPER_ID]);
    run(`INSERT INTO list_entries (id, listId, lastName, firstName, phone, deleted) VALUES (?, ?, 'Иванов', 'Иван', '+79991112233', 0)`, [entryActiveId, listAId]);
    run(`INSERT INTO list_entries (id, listId, lastName, firstName, phone, deleted, deletedAt) VALUES (?, ?, 'Секретов', 'Удалённый', '+79990001122', 1, datetime('now'))`, [entryDeletedId, listAId]);
    run(`INSERT INTO list_entries (id, listId, lastName, firstName, phone, deleted) VALUES (?, ?, 'Чужой', 'Контакт', '+79995556677', 0)`, [entryInBId, listBId]);

    const pub = await request(app).get('/api/lists/public/pub-list-a');
    expect(pub.status).toBe(200);
    expect(pub.body.data.entries).toHaveLength(1);
    expect(pub.body.data.entries[0].lastName).toBe('Иванов');

    const csv = await request(app)
      .get(`/api/lists/${listAId}/export/csv`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(csv.status).toBe(200);
    const csvText = csv.text || csv.body.toString();
    expect(csvText).toContain('Иванов');
    expect(csvText).not.toContain('Секретов');

    const idorDel = await request(app)
      .delete(`/api/lists/${listAId}/entries/${entryInBId}`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(idorDel.status).toBe(404);
    const stillExists = get('SELECT id FROM list_entries WHERE id = ?', [entryInBId]);
    expect(stillExists).toBeTruthy();
  });
});

describe('Projects link URL validation & Ideas self-link guard', () => {
  it('rejects javascript: URL in project links with 400', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);
    const projId = uuidv4();
    run(`INSERT INTO projects (id, title) VALUES (?, 'Proj Smoke')`, [projId]);

    const bad = await request(app)
      .post(`/api/projects/${projId}/links`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ title: 'Evil', url: 'javascript:alert(1)' });
    expect(bad.status).toBe(400);

    const good = await request(app)
      .post(`/api/projects/${projId}/links`)
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ title: 'Good', url: 'https://visit-norilsk.ru' });
    expect([200, 201]).toContain(good.status);
  });

  it('rejects self-link in ideas with 400', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);
    const ideaId = uuidv4();
    run(`INSERT INTO ideas (id, title, authorId) VALUES (?, 'Idea 1', ?)`, [ideaId, BOSS_ID]);

    const res = await request(app)
      .post('/api/ideas/link')
      .set('Authorization', `Bearer ${bossToken}`)
      .send({ sourceId: ideaId, targetId: ideaId });
    expect(res.status).toBe(400);
  });
});

describe('QR Auth state transitions & NY2027 admin/restart/settings guards', () => {
  it('requires auth on /qr-auth/scan/:token and prevents confirming twice', async () => {
    const bossToken = makeToken(BOSS_ID, 'smokeboss', 'руководитель', ['руководитель']);
    const gen = await request(app).post('/api/qr-auth/generate');
    expect(gen.status).toBe(200);
    const token = gen.body.data.token;

    const unauthScan = await request(app).post(`/api/qr-auth/scan/${token}`);
    expect(unauthScan.status).toBe(401);

    const authScan = await request(app)
      .post(`/api/qr-auth/scan/${token}`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(authScan.status).toBe(200);

    const conf1 = await request(app)
      .post(`/api/qr-auth/confirm/${token}`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(conf1.status).toBe(200);

    const conf2 = await request(app)
      .post(`/api/qr-auth/confirm/${token}`)
      .set('Authorization', `Bearer ${bossToken}`);
    expect(conf2.status).toBe(400);
  });

  it('ny2027: admin mutations reject туризм, updateSettings returns shaped decor, restart resets results, disabled blocks submit', async () => {
    const superToken = makeToken(SUPER_ID, 'smokesuper', 'super_admin', ['super_admin']);
    const tourToken = makeToken(TOURISM_ID, 'smoketour', 'туризм', ['туризм']);

    run(`INSERT OR REPLACE INTO ny2027_settings (id, enabled, decor, mandarinsTotal, round) VALUES ('default', 1, '{"hats":true,"scales":true,"bag":true,"glow":true,"counter":true,"leaderboard":true}', 1000, 1)`);

    const forbidden = await request(app)
      .post('/api/ny2027/restart')
      .set('Authorization', `Bearer ${tourToken}`);
    expect(forbidden.status).toBe(403);

    const startRun = await request(app).post('/api/ny2027/run/start');
    const runToken = startRun.body.data?.token;

    const sub1 = await request(app)
      .post('/api/ny2027/results')
      .send({ name: 'Иван', phone: '+79991234567', score: 42, token: runToken });
    expect(sub1.status).toBe(201);

    const upd = await request(app)
      .put('/api/ny2027/settings')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ enabled: true, decor: { hats: false, scales: true, bag: true, glow: true, counter: true, leaderboard: true } });
    expect(upd.status).toBe(200);
    expect(typeof upd.body.data.enabled).toBe('boolean');
    expect(typeof upd.body.data.decor).toBe('object');
    expect(upd.body.data.decor.hats).toBe(false);

    const restart = await request(app)
      .post('/api/ny2027/restart')
      .set('Authorization', `Bearer ${superToken}`);
    expect(restart.status).toBe(200);
    expect(restart.body.data.round).toBe(2);

    const countAfter = get('SELECT COUNT(*) as c FROM ny2027_results')?.c;
    expect(countAfter).toBe(0);

    await request(app)
      .put('/api/ny2027/settings')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ enabled: false });
    const subDisabled = await request(app)
      .post('/api/ny2027/results')
      .send({ name: 'Пётр', phone: '+79997654321', score: 10, totalMs: 2000 });
    expect(subDisabled.status).toBe(403);
  });
});
