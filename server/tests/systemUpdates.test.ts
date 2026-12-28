import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import systemUpdatesRoutes from '../routes/systemUpdates';
import { generateToken } from '../middleware/auth';
import { errorHandler } from '../middleware/errorHandler';
import { run } from '../db/database';
import { setupTestDb } from './helpers/testDb';

const app = express();
app.use(express.json());

beforeAll(() => {
  setupTestDb();
});
app.use('/api/system-updates', systemUpdatesRoutes);
app.use(errorHandler);

function userToken(id: string, username: string, role: string, roles: string[]) {
  return generateToken({ id, username, role, roles });
}

function bossToken() {
  return userToken('test-admin-id', 'testadmin', 'руководитель', ['руководитель']);
}

function superToken(id: string, username: string) {
  return userToken(id, username, 'super_admin', ['super_admin']);
}

describe('System Updates API (/api/system-updates)', () => {
  let superId: string;
  let superJwt: string;

  beforeAll(() => {
    superId = uuidv4();
    const hash = bcrypt.hashSync('pass123', 10);
    run(
      `INSERT INTO users (id, username, password, fullName, email, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [superId, 'updatessuper', hash, 'Liberty Admin', 'updatessuper@test.local', 'super_admin', 'super_admin'],
    );
    superJwt = superToken(superId, 'updatessuper');
  });

  it('requires authentication for GET (401)', async () => {
    const res = await request(app).get('/api/system-updates');
    expect(res.status).toBe(401);
  });

  it('allows any authenticated user to read updates, but forbids non-super_admin writes (403)', async () => {
    const empty = await request(app)
      .get('/api/system-updates')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(empty.status).toBe(200);
    expect(empty.body.success).toBe(true);
    expect(empty.body.data.updates).toEqual([]);
    expect(empty.body.data.counts).toEqual({ total: 0, feature: 0, bug: 0, optimization: 0 });

    const deniedCreate = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${bossToken()}`)
      .send({ category: 'feature', content: 'Попытка без прав' });
    expect(deniedCreate.status).toBe(403);

    const deniedUpdate = await request(app)
      .put('/api/system-updates/some-id')
      .set('Authorization', `Bearer ${bossToken()}`)
      .send({ content: 'Изменение' });
    expect(deniedUpdate.status).toBe(403);

    const deniedDelete = await request(app)
      .delete('/api/system-updates/some-id')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(deniedDelete.status).toBe(403);
  });

  it('validates category and content on create (400)', async () => {
    const badCat = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'invalid', content: 'Текст' });
    expect(badCat.status).toBe(400);

    const emptyContent = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'feature', content: '   ' });
    expect(emptyContent.status).toBe(400);
  });

  it('creates updates with automatic date for feature, bug, optimization', async () => {
    const before = Date.now() - 2000;

    const r1 = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'feature', content: 'Добавлен новый модуль отчётов' });
    expect(r1.status).toBe(201);
    expect(r1.body.success).toBe(true);
    expect(r1.body.data.update.category).toBe('feature');
    expect(r1.body.data.update.content).toBe('Добавлен новый модуль отчётов');
    expect(r1.body.data.update.createdByName).toBe('Liberty Admin');
    expect(r1.body.data.update.isPinned).toBe(false);
    const ts1 = Date.parse(r1.body.data.update.updateDate);
    expect(ts1).toBeGreaterThanOrEqual(before);

    const r2 = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'bug', content: 'Исправлена ошибка сохранения аватара' });
    expect(r2.status).toBe(201);
    expect(r2.body.data.update.category).toBe('bug');

    const r3 = await request(app)
      .post('/api/system-updates')
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'optimization', content: 'Ускорена загрузка дашборда', isPinned: true });
    expect(r3.status).toBe(201);
    expect(r3.body.data.update.category).toBe('optimization');
    expect(r3.body.data.update.isPinned).toBe(true);
    expect(r3.body.data.counts).toEqual({ total: 3, feature: 1, bug: 1, optimization: 1 });

    // Regular user sees all 3, with pinned first
    const list = await request(app)
      .get('/api/system-updates')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(list.status).toBe(200);
    expect(list.body.data.updates).toHaveLength(3);
    expect(list.body.data.updates[0].id).toBe(r3.body.data.update.id);
    expect(list.body.data.updates[0].isPinned).toBe(true);
    expect(list.body.data.counts).toEqual({ total: 3, feature: 1, bug: 1, optimization: 1 });

    // Filter by category
    const bugsOnly = await request(app)
      .get('/api/system-updates?category=bug')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(bugsOnly.status).toBe(200);
    expect(bugsOnly.body.data.updates).toHaveLength(1);
    expect(bugsOnly.body.data.updates[0].category).toBe('bug');
    // Counts still reflect full totals
    expect(bugsOnly.body.data.counts.total).toBe(3);

    // Edit entry
    const id1 = r1.body.data.update.id;
    const edited = await request(app)
      .put(`/api/system-updates/${id1}`)
      .set('Authorization', `Bearer ${superJwt}`)
      .send({ category: 'optimization', content: 'Оптимизирован модуль отчётов', isPinned: false });
    expect(edited.status).toBe(200);
    expect(edited.body.data.update.category).toBe('optimization');
    expect(edited.body.data.update.content).toBe('Оптимизирован модуль отчётов');
    expect(edited.body.data.counts).toEqual({ total: 3, feature: 0, bug: 1, optimization: 2 });

    // Delete entry
    const deleted = await request(app)
      .delete(`/api/system-updates/${id1}`)
      .set('Authorization', `Bearer ${superJwt}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.counts).toEqual({ total: 2, feature: 0, bug: 1, optimization: 1 });

    // Delete non-existent → 404
    const missing = await request(app)
      .delete(`/api/system-updates/${id1}`)
      .set('Authorization', `Bearer ${superJwt}`);
    expect(missing.status).toBe(404);
  });
});
