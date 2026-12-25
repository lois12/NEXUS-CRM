import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import dashboardRoutes from '../routes/dashboard';
import authRoutes from '../routes/auth';
import { generateToken } from '../middleware/auth';
import { run, query } from '../db/database';
import { logActivity } from '../utils/activityLogger';
import { setupTestDb } from './helpers/testDb';

const app = express();
app.use(express.json());

beforeAll(() => {
  setupTestDb();
});
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);

function adminToken() {
  return generateToken({
    id: 'test-admin-id',
    username: 'testadmin',
    role: 'руководитель',
    roles: ['руководитель'],
  });
}

function superToken(id: string, username: string) {
  return generateToken({ id, username, role: 'super_admin', roles: ['super_admin'] });
}

describe('Dashboard API', () => {
  describe('GET /api/dashboard/stats', () => {
    it('should return dashboard statistics', async () => {
      const res = await request(app)
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });

    it('should require authentication', async () => {
      const res = await request(app).get('/api/dashboard/stats');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/dashboard/online (Team Pulse)', () => {
    it('should list recently-active users and require super_admin', async () => {
      const superId = uuidv4();
      const hash = bcrypt.hashSync('test123', 10);
      run(
        `INSERT INTO users (id, username, password, fullName, email, role, roles, lastSeen)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        [superId, 'pulseadmin', hash, 'Pulse Admin', 'pulse@test.local', 'super_admin', 'super_admin'],
      );

      // Not super_admin → 403
      const denied = await request(app)
        .get('/api/dashboard/online')
        .set('Authorization', `Bearer ${adminToken()}`);
      expect(denied.status).toBe(403);

      // super_admin → 200, and the just-seeded user counts as online (lastSeen = now)
      const res = await request(app)
        .get('/api/dashboard/online')
        .set('Authorization', `Bearer ${superToken(superId, 'pulseadmin')}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.online)).toBe(true);
      expect(Array.isArray(res.body.data.recent)).toBe(true);
      expect(res.body.data.totalUsers).toBeGreaterThan(0);
      expect(res.body.data.online.some((u: any) => u.id === superId)).toBe(true);
    });

    it('should require authentication', async () => {
      const res = await request(app).get('/api/dashboard/online');
      expect(res.status).toBe(401);
    });
  });

  describe('Site Effects (/api/dashboard/effects)', () => {
    it('should return default empty effects publicly without auth', async () => {
      const res = await request(app).get('/api/dashboard/effects');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.effect).toBe('none');
      expect(res.body.data.effects).toEqual([]);
      expect(res.body.data.intensity).toBe('medium');
    });

    it('should reject updates from non-super_admin and invalid payload', async () => {
      const denied = await request(app)
        .post('/api/dashboard/effects')
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({ effects: ['snow'] });
      expect(denied.status).toBe(403);

      const superId = uuidv4();
      const token = superToken(superId, 'fxsuper');
      const badSingle = await request(app)
        .post('/api/dashboard/effects')
        .set('Authorization', `Bearer ${token}`)
        .send({ effect: 'invalid-effect' });
      expect(badSingle.status).toBe(400);

      const badMulti = await request(app)
        .post('/api/dashboard/effects')
        .set('Authorization', `Bearer ${token}`)
        .send({ effects: ['snow', 'bogus'] });
      expect(badMulti.status).toBe(400);
    });

    it('should persist multiple simultaneous effects including new ones for super_admin', async () => {
      const superId = uuidv4();
      const token = superToken(superId, 'fxsuper2');

      const save = await request(app)
        .post('/api/dashboard/effects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          effects: ['snow', 'aurora', 'cyber_scan', 'cursor_trail', 'click_burst'],
          intensity: 'high',
          showOnPublic: true,
          cursorTrailStyle: 'gold',
          clickBurstStyle: 'hearts',
          newYear: { tree: true, gifts: true, bells: false, stars: true, balls: true, snow: true },
        });
      expect(save.status).toBe(200);
      expect(save.body.success).toBe(true);
      expect(save.body.data.effects).toEqual(['snow', 'aurora', 'cyber_scan', 'cursor_trail', 'click_burst']);
      expect(save.body.data.effect).toBe('snow');
      expect(save.body.data.cursorTrailStyle).toBe('gold');
      expect(save.body.data.clickBurstStyle).toBe('hearts');
      expect(save.body.data.intensity).toBe('high');
      expect(save.body.data.newYear.bells).toBe(false);

      const read = await request(app).get('/api/dashboard/effects');
      expect(read.status).toBe(200);
      expect(read.body.data.effects).toEqual(['snow', 'aurora', 'cyber_scan', 'cursor_trail', 'click_burst']);
      expect(read.body.data.newYear.bells).toBe(false);
    });

    it('should remain compatible with legacy single effect payload', async () => {
      const superId = uuidv4();
      const token = superToken(superId, 'fxsuper3');

      const save = await request(app)
        .post('/api/dashboard/effects')
        .set('Authorization', `Bearer ${token}`)
        .send({ effect: 'autumn' });
      expect(save.status).toBe(200);
      expect(save.body.data.effects).toEqual(['autumn']);
      expect(save.body.data.effect).toBe('autumn');
    });
  });

  describe('User Activity Log (/api/dashboard/activity)', () => {
    let superId: string;
    let workerId: string;
    let superJwt: string;
    let workerJwt: string;

    beforeAll(() => {
      const hash = bcrypt.hashSync('pass123', 10);
      superId = uuidv4();
      workerId = uuidv4();
      run(
        `INSERT INTO users (id, username, password, fullName, email, role, roles, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [superId, 'actsuper', hash, 'Главный Супер', 'actsuper@test.local', 'super_admin', 'super_admin', 'Директор'],
      );
      run(
        `INSERT INTO users (id, username, password, fullName, email, role, roles, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [workerId, 'actworker', hash, 'Ирина Менеджер', 'actworker@test.local', 'редактор', 'редактор', 'Менеджер'],
      );
      superJwt = superToken(superId, 'actsuper');
      workerJwt = generateToken({ id: workerId, username: 'actworker', role: 'редактор', roles: ['редактор'] });

      // Insert sample activities via logActivity
      logActivity({
        userId: workerId,
        actorName: 'Ирина Менеджер',
        type: 'user_login',
        module: 'auth',
        description: 'Ирина Менеджер вошла в систему',
        ip: '192.168.1.10',
      });
      logActivity({
        userId: workerId,
        actorName: 'Ирина Менеджер',
        type: 'file_uploaded',
        module: 'materials',
        description: 'Загружен файл «отчёт.pdf» (папка: Документы)',
        ip: '192.168.1.10',
      });
      logActivity({
        userId: workerId,
        actorName: 'Ирина Менеджер',
        type: 'registration_created',
        module: 'registrations',
        description: 'Создана регистрация «Форум 2026»',
        ip: '192.168.1.10',
      });
      logActivity({
        userId: superId,
        actorName: 'Главный Супер',
        type: 'post_created',
        module: 'content',
        description: 'Создан пост «Новость недели»',
        ip: '10.0.0.1',
      });
    });

    it('should require authentication (401) and super_admin role (403)', async () => {
      const unauth = await request(app).get('/api/dashboard/activity');
      expect(unauth.status).toBe(401);

      const bossDenied = await request(app)
        .get('/api/dashboard/activity')
        .set('Authorization', `Bearer ${adminToken()}`);
      expect(bossDenied.status).toBe(403);

      const workerDenied = await request(app)
        .get('/api/dashboard/activity')
        .set('Authorization', `Bearer ${workerJwt}`);
      expect(workerDenied.status).toBe(403);

      const exportDenied = await request(app)
        .get('/api/dashboard/activity/export')
        .set('Authorization', `Bearer ${adminToken()}`);
      expect(exportDenied.status).toBe(403);
    });

    it('should return full activity log, stats, and per-user breakdown for super_admin', async () => {
      const res = await request(app)
        .get('/api/dashboard/activity')
        .set('Authorization', `Bearer ${superJwt}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(4);
      expect(res.body.data.stats.total).toBeGreaterThanOrEqual(4);
      expect(res.body.data.stats.logins).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.uploads).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.registrations).toBeGreaterThanOrEqual(1);
      expect(res.body.data.stats.posts).toBeGreaterThanOrEqual(1);

      const workerStat = res.body.data.byUser.find((u: any) => u.userId === workerId);
      expect(workerStat).toBeDefined();
      expect(workerStat.totalCount).toBe(3);
      expect(workerStat.loginCount).toBe(1);
      expect(workerStat.uploadCount).toBe(1);
      expect(workerStat.regCount).toBe(1);
    });

    it('should filter activities by userId, module, type, and search query', async () => {
      const byUser = await request(app)
        .get(`/api/dashboard/activity?userId=${workerId}`)
        .set('Authorization', `Bearer ${superJwt}`);
      expect(byUser.status).toBe(200);
      expect(byUser.body.data.items.every((i: any) => i.userId === workerId)).toBe(true);
      expect(byUser.body.data.total).toBe(3);

      const byModule = await request(app)
        .get('/api/dashboard/activity?module=materials')
        .set('Authorization', `Bearer ${superJwt}`);
      expect(byModule.status).toBe(200);
      expect(byModule.body.data.items.every((i: any) => i.module === 'materials')).toBe(true);
      expect(byModule.body.data.total).toBe(1);

      const bySearch = await request(app)
        .get('/api/dashboard/activity?search=' + encodeURIComponent('Форум 2026'))
        .set('Authorization', `Bearer ${superJwt}`);
      expect(bySearch.status).toBe(200);
      expect(bySearch.body.data.total).toBe(1);
      expect(bySearch.body.data.items[0].type).toBe('registration_created');
    });

    it('should log real login and logout events through auth endpoints', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ username: 'actworker', password: 'pass123' });
      expect(loginRes.status).toBe(200);
      const token = loginRes.body.data.token;

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`);
      expect(logoutRes.status).toBe(200);

      const rows = query<any>(
        "SELECT type, module, actorName, ip FROM activities WHERE userId = ? AND type IN ('user_login', 'user_logout') ORDER BY rowid DESC LIMIT 2",
        [workerId],
      );
      expect(rows.length).toBe(2);
      expect(rows[0].type).toBe('user_logout');
      expect(rows[0].actorName).toBe('Ирина Менеджер');
      expect(rows[1].type).toBe('user_login');
    });

    it('should export CSV with UTF-8 BOM and semicolon delimiter for super_admin', async () => {
      const res = await request(app)
        .get(`/api/dashboard/activity/export?userId=${workerId}`)
        .set('Authorization', `Bearer ${superJwt}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('nexus-activity-');
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      expect(res.text).toContain('Ирина Менеджер');
      expect(res.text).toContain('отчёт.pdf');
      expect(res.text).toContain(';');
    });
  });
});
