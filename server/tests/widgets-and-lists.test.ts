import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run } from '../db/database';
import { generateToken } from '../middleware/auth';
import { widgetAuthRouter, publicWidgetRouter } from '../routes/widgets';
import listRoutes, { publicRouter as publicListRouter } from '../routes/lists';

const BOSS_ID = 'wl-boss-id';
const INFO1_ID = 'wl-info1-id';
const INFO2_ID = 'wl-info2-id';
const TOUR_ID = 'wl-tour-id';

const app = express();
app.use(express.json());
app.use('/api/widgets', widgetAuthRouter);
app.use('/api', publicWidgetRouter);
app.use('/api', publicListRouter);
app.use('/api/lists', listRoutes);
app.use((err: any, _req: any, res: any, _next: any) => { res.status(500).json({ err: err?.message }); });

function tok(id: string, username: string, role: string) {
  return generateToken({ id, username, role, roles: [role] });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  for (const [id, u, r] of [
    [BOSS_ID, 'wlboss', 'руководитель'],
    [INFO1_ID, 'wlinfo1', 'информационный'],
    [INFO2_ID, 'wlinfo2', 'информационный'],
    [TOUR_ID, 'wltour', 'туризм'],
  ]) {
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, u, hash, `${u}@test.local`, u, r, r],
    );
  }
});

describe('Widgets API full lifecycle & RBAC', () => {
  it('blocks туризм write/delete, supports publish/duplicate/pin/clearPassword and duplicate slug protection', async () => {
    const bossTok = tok(BOSS_ID, 'wlboss', 'руководитель');
    const tourTok = tok(TOUR_ID, 'wltour', 'туризм');
    const infoTok = tok(INFO1_ID, 'wlinfo1', 'информационный');

    // Tourism cannot create widgets
    const tourCreate = await request(app)
      .post('/api/widgets')
      .set('Authorization', `Bearer ${tourTok}`)
      .send({ title: 'Blocked' });
    expect(tourCreate.status).toBe(403);

    // Info creates widget, sets password, publishes
    const created = await request(app)
      .post('/api/widgets')
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ title: 'Виджет 1', description: 'Тест', category: 'info', folder: 'main' });
    expect(created.status).toBe(201);
    const w1Id = created.body.data.id;

    await request(app)
      .put(`/api/widgets/${w1Id}`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ htmlCode: '<h1>Hello</h1>' });

    await request(app)
      .put(`/api/widgets/${w1Id}/publish-settings`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ customSlug: 'my-custom-slug', password: 'passOne' });

    const pub1 = await request(app)
      .put(`/api/widgets/${w1Id}/publish`)
      .set('Authorization', `Bearer ${infoTok}`);
    expect(pub1.status).toBe(200);
    expect(pub1.body.data.isPublic).toBe(1);

    // Second widget cannot take same customSlug
    const created2 = await request(app)
      .post('/api/widgets')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ title: 'Виджет 2' });
    const w2Id = created2.body.data.id;
    const dupSlug = await request(app)
      .put(`/api/widgets/${w2Id}/publish-settings`)
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ customSlug: 'my-custom-slug' });
    expect(dupSlug.status).toBe(400);

    // Duplicate widget resets isPublic=0 and hasPassword=false
    const dup = await request(app)
      .post(`/api/widgets/${w1Id}/duplicate`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(dup.status).toBe(201);
    expect(dup.body.data.isPublic).toBe(0);
    expect(dup.body.data.hasPassword).toBe(false);
    expect(dup.body.data.password).toBeUndefined();

    // clearPassword removes password gate so public widget opens directly
    const clearRes = await request(app)
      .put(`/api/widgets/${w1Id}/publish-settings`)
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ clearPassword: true });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.data.hasPassword).toBe(false);

    const pubGet = await request(app).get('/api/w/my-custom-slug');
    expect(pubGet.status).toBe(200);
    expect(pubGet.body.data.htmlCode).toBe('<h1>Hello</h1>');

    // Toggle pin & unpublish
    const pinned = await request(app)
      .put(`/api/widgets/${w1Id}/pin`)
      .set('Authorization', `Bearer ${infoTok}`);
    expect(pinned.body.data.isPinned).toBe(1);

    const unpub = await request(app)
      .put(`/api/widgets/${w1Id}/publish`)
      .set('Authorization', `Bearer ${infoTok}`);
    expect(unpub.body.data.isPublic).toBe(0);
  });
});

describe('Lists API full lifecycle, trash, massAction, numeric PDF export & ownership RBAC', () => {
  it('handles fields reorder, entries CRUD, trash/restore/empty, massAction, numeric PDF export, and ownership', async () => {
    const info1Tok = tok(INFO1_ID, 'wlinfo1', 'информационный');
    const info2Tok = tok(INFO2_ID, 'wlinfo2', 'информационный');
    const bossTok = tok(BOSS_ID, 'wlboss', 'руководитель');

    // Create list
    const created = await request(app)
      .post('/api/lists')
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ name: 'Список гостей', description: 'Тест' });
    expect(created.status).toBe(201);
    const listId = created.body.data.id;

    // Add two fields & reorder
    const f1 = await request(app)
      .post(`/api/lists/${listId}/fields`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ type: 'text', label: 'Возраст', position: 0 });
    expect(f1.status, JSON.stringify(f1.body)).toBe(201);
    const f2 = await request(app)
      .post(`/api/lists/${listId}/fields`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ type: 'text', label: 'Город', position: 1 });
    expect(f2.status, JSON.stringify(f2.body)).toBe(201);
    const reorder = await request(app)
      .put(`/api/lists/${listId}/fields-reorder`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ order: [f2.body.data.id, f1.body.data.id] });
    expect(reorder.status).toBe(200);

    // Add two entries (one with numeric custom answer!)
    const e1 = await request(app)
      .post(`/api/lists/${listId}/entries`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ lastName: 'Абрамов', firstName: 'Олег', phone: '+79991110000', answers: { [f1.body.data.id]: 25 } });
    expect(e1.status).toBe(201);
    const e1Id = e1.body.data.id;

    const e2 = await request(app)
      .post(`/api/lists/${listId}/entries`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ lastName: 'Борисов', firstName: 'Антон', phone: '+79992220000' });
    expect(e2.status).toBe(201);
    const e2Id = e2.body.data.id;

    // Toggle called & massAction pin/star/delete/restore
    const tog = await request(app)
      .patch(`/api/lists/${listId}/entries/${e1Id}/toggle`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ field: 'called' });
    expect(tog.status).toBe(200);
    expect(tog.body.data.called).toBe(1);

    const massPin = await request(app)
      .post(`/api/lists/${listId}/mass-action`)
      .set('Authorization', `Bearer ${info1Tok}`)
      .send({ action: 'pin', entryIds: [e1Id, e2Id] });
    expect(massPin.status).toBe(200);

    // Delete e2 -> goes to trash -> restore -> delete again -> emptyTrash
    await request(app)
      .delete(`/api/lists/${listId}/entries/${e2Id}`)
      .set('Authorization', `Bearer ${info1Tok}`);
    const trash = await request(app)
      .get(`/api/lists/${listId}/trash`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(trash.body.data).toHaveLength(1);

    await request(app)
      .post(`/api/lists/${listId}/entries/${e2Id}/restore`)
      .set('Authorization', `Bearer ${info1Tok}`);
    await request(app)
      .delete(`/api/lists/${listId}/entries/${e2Id}`)
      .set('Authorization', `Bearer ${info1Tok}`);
    const emptied = await request(app)
      .delete(`/api/lists/${listId}/trash`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(emptied.status).toBe(200);

    // PDF export with numeric custom field answer (25) does not crash 500
    const pdf = await request(app)
      .get(`/api/lists/${listId}/export/pdf`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(pdf.status).toBe(200);
    expect(pdf.text).toContain('Абрамов');
    expect(pdf.text).toContain('25');

    // Duplicate list copies only non-deleted entries (1 entry)
    const dup = await request(app)
      .post(`/api/lists/${listId}/duplicate`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(dup.status).toBe(201);
    const dupFull = await request(app)
      .get(`/api/lists/${dup.body.data.id}`)
      .set('Authorization', `Bearer ${info1Tok}`);
    expect(dupFull.body.data.entries).toHaveLength(1);

    // Ownership RBAC: another информационный cannot update or delete info1's list, but руководитель can!
    const otherUpdate = await request(app)
      .put(`/api/lists/${listId}`)
      .set('Authorization', `Bearer ${info2Tok}`)
      .send({ name: 'Взлом' });
    expect(otherUpdate.status).toBe(403);

    const bossUpdate = await request(app)
      .put(`/api/lists/${listId}`)
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ name: 'Список гостей (обновлён)' });
    expect(bossUpdate.status).toBe(200);
  });
});
