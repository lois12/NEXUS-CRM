import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import materialsRoutes from '../routes/materials';
import brandRoutes from '../routes/brand';
import eventsRoutes from '../routes/events';
import rolesRoutes from '../routes/roles';
import dashboardRoutes from '../routes/dashboard';
import linksRoutes from '../routes/links';
import { redirectLink } from '../controllers/shortLinkController';
import pdRequestRoutes from '../routes/pdRequest';
import pushRoutes from '../routes/push';

const SUPER_ID = 'crm-super-id';
const BOSS_ID = 'crm-boss-id';
const INFO1_ID = 'crm-info1-id';
const INFO2_ID = 'crm-info2-id';
const TOUR_ID = 'crm-tour-id';

const app = express();
app.use(express.json());
app.use('/api/materials', materialsRoutes);
app.use('/api/brand', brandRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/links', linksRoutes);
app.get('/s/:code', redirectLink as any);
app.use('/api/pd-request', pdRequestRoutes);
app.use('/api/push', pushRoutes);
app.use((err: any, _req: any, res: any, _next: any) => { res.status(500).json({ err: err?.message }); });

function tok(id: string, username: string, role: string) {
  return generateToken({ id, username, role, roles: [role] });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  run(`CREATE TABLE IF NOT EXISTS short_links (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    url TEXT NOT NULL,
    createdBy TEXT NOT NULL,
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`CREATE TABLE IF NOT EXISTS feedback_messages (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userName TEXT,
    message TEXT,
    page TEXT DEFAULT '',
    status TEXT DEFAULT 'new',
    createdAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run('ALTER TABLE materials ADD COLUMN folder TEXT DEFAULT ""', [], true);
  run('ALTER TABLE materials ADD COLUMN thumbnailUrl TEXT', [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  for (const [id, u, r] of [
    [SUPER_ID, 'crmsuper', 'super_admin'],
    [BOSS_ID, 'crmboss', 'руководитель'],
    [INFO1_ID, 'crminfo1', 'информационный'],
    [INFO2_ID, 'crminfo2', 'информационный'],
    [TOUR_ID, 'crmtour', 'туризм'],
  ]) {
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, u, hash, `${u}@test.local`, u, r, r],
    );
  }
});

describe('Materials ownership RBAC', () => {
  it('blocks non-owner информационный from editing/deleting another user material, allows owner & руководитель', async () => {
    const mat1Id = uuidv4();
    run(
      `INSERT INTO materials (id, name, url, mimeType, size, type, uploadedBy) VALUES (?, 'doc.txt', '/uploads/doc.txt', 'text/plain', 10, 'document', ?)`,
      [mat1Id, INFO1_ID],
    );

    const info2Tok = tok(INFO2_ID, 'crminfo2', 'информационный');
    const info1Tok = tok(INFO1_ID, 'crminfo1', 'информационный');
    const bossTok = tok(BOSS_ID, 'crmboss', 'руководитель');

    const otherEdit = await request(app)
      .put(`/api/materials/${mat1Id}`)
      .set('Authorization', `Bearer ${info2Tok}`)
      .send({ folder: 'hacked' });
    expect(otherEdit.status, JSON.stringify(otherEdit.body)).toBe(403);

    const ownEdit = await request(app)
      .put(`/api/materials/${mat1Id}`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ folder: 'my-folder' });
    expect(ownEdit.status).toBe(200);

    const bossDel = await request(app)
      .delete(`/api/materials/${mat1Id}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(bossDel.status).toBe(200);
  });
});

describe('BrandBank & Events blocks RBAC', () => {
  it('blocks туризм on brand writes and event blocks, enforces delete roles', async () => {
    const tourTok = tok(TOUR_ID, 'crmtour', 'туризм');
    const infoTok = tok(INFO1_ID, 'crminfo1', 'информационный');
    const bossTok = tok(BOSS_ID, 'crmboss', 'руководитель');

    const tourBrand = await request(app)
      .post('/api/brand')
      .set('Authorization', `Bearer ${tourTok}`)
      .send({ name: 'Logo', url: '/uploads/x.png' });
    expect(tourBrand.status).toBe(403);

    const brandId = uuidv4();
    run(
      `INSERT INTO brand_assets (id, name, category, description, url, mimeType, size, uploadedBy) VALUES (?, 'Brand 1', 'logo', '', '/uploads/b.png', 'image/png', 100, ?)`,
      [brandId, INFO1_ID],
    );
    const infoDelBrand = await request(app)
      .delete(`/api/brand/${brandId}`)
      .set('Authorization', `Bearer ${infoTok}`);
    expect(infoDelBrand.status).toBe(403);

    const bossDelBrand = await request(app)
      .delete(`/api/brand/${brandId}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(bossDelBrand.status).toBe(200);

    // Event blocks: туризм 403, missing event 404, info creates & deletes block
    const eventId = uuidv4();
    run(`INSERT INTO events (id, title) VALUES (?, 'Событие')`, [eventId]);

    const tourBlock = await request(app)
      .post(`/api/events/${eventId}/blocks`)
      .set('Authorization', `Bearer ${tourTok}`)
      .send({ title: 'Блок' });
    expect(tourBlock.status).toBe(403);

    const missingEv = await request(app)
      .post(`/api/events/${uuidv4()}/blocks`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ title: 'Блок' });
    expect(missingEv.status).toBe(404);

    const addBlock = await request(app)
      .post(`/api/events/${eventId}/blocks`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ title: 'Сценарий', responsiblePerson: 'Иван' });
    expect(addBlock.status).toBe(200);
    const blockId = addBlock.body.data.id;

    const delBlock = await request(app)
      .delete(`/api/events/${eventId}/blocks/${blockId}`)
      .set('Authorization', `Bearer ${infoTok}`);
    expect(delBlock.status).toBe(200);
  });
});

describe('Super_admin boundaries, short links, PD request & push unsubscribe scoping', () => {
  it('restricts admin endpoints to super_admin, validates short links, handles pd-request & scopes push unsubscribe', async () => {
    const superTok = tok(SUPER_ID, 'crmsuper', 'super_admin');
    const bossTok = tok(BOSS_ID, 'crmboss', 'руководитель');
    const info1Tok = tok(INFO1_ID, 'crminfo1', 'информационный');
    const info2Tok = tok(INFO2_ID, 'crminfo2', 'информационный');

    // Boss cannot edit role matrix, maintenance, effects, or list backups (super_admin only)
    expect((await request(app).put('/api/roles/matrix').set('Authorization', `Bearer ${bossTok}`).send({ matrix: {} })).status).toBe(403);
    expect((await request(app).post('/api/dashboard/maintenance').set('Authorization', `Bearer ${bossTok}`).send({ pages: [] })).status).toBe(403);
    expect((await request(app).get('/api/dashboard/backups').set('Authorization', `Bearer ${bossTok}`)).status).toBe(403);

    // Super admin can read role matrix & save maintenance
    expect((await request(app).get('/api/roles/matrix').set('Authorization', `Bearer ${superTok}`)).status).toBe(200);
    expect((await request(app).post('/api/dashboard/maintenance').set('Authorization', `Bearer ${superTok}`).send({ pages: [] })).status).toBe(200);

    // Short links: reject javascript:, accept https:, idempotent, redirects /s/:code
    const badUrl = await request(app)
      .post('/api/links/shorten')
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ url: 'javascript:alert(1)' });
    expect(badUrl.status).toBe(400);

    const okUrl = await request(app)
      .post('/api/links/shorten')
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ url: 'https://visit-norilsk.ru/events' });
    expect(okUrl.status).toBe(201);
    const code = okUrl.body.data.code;

    const redir = await request(app).get(`/s/${code}`);
    expect(redir.status).toBe(302);
    expect(redir.headers.location).toBe('https://visit-norilsk.ru/events');

    // PD request validation & creation
    const badPd = await request(app).post('/api/pd-request').send({ type: 'invalid', contact: 'a' });
    expect(badPd.status).toBe(400);
    const okPd = await request(app).post('/api/pd-request').send({ type: 'delete', contact: 'user@nexus.ru', message: 'Прошу удалить данные' });
    expect(okPd.status).toBe(201);
    expect(get('SELECT COUNT(*) as c FROM feedback_messages WHERE id = ?', [okPd.body.data.id])?.c).toBe(1);

    // Push unsubscribe scoping: user B cannot remove user A's push subscription
    const ep = 'https://push.example.com/sub-user-a';
    run(`INSERT INTO push_subscriptions (id, userId, endpoint, p256dh, auth, userAgent) VALUES (?, ?, ?, 'k1', 'a1', 'test')`, [uuidv4(), INFO1_ID, ep]);

    await request(app)
      .post('/api/push/unsubscribe')
      .set('Authorization', `Bearer ${info2Tok}`)
      .send({ endpoint: ep });
    expect(get('SELECT COUNT(*) as c FROM push_subscriptions WHERE endpoint = ? AND userId = ?', [ep, INFO1_ID])?.c).toBe(1);

    await request(app)
      .post('/api/push/unsubscribe')
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ endpoint: ep });
    expect(get('SELECT COUNT(*) as c FROM push_subscriptions WHERE endpoint = ? AND userId = ?', [ep, INFO1_ID])?.c).toBe(0);
  });
});
