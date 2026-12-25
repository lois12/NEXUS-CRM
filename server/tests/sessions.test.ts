import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import authRoutes from '../routes/auth';
import sessionsRoutes from '../routes/sessions';
import dashboardRoutes from '../routes/dashboard';
import { generateToken } from '../middleware/auth';
import { run, query } from '../db/database';
import { parseUserAgent } from '../utils/sessionTracker';
import { setupTestDb } from './helpers/testDb';

const app = express();
app.use(express.json());

beforeAll(() => {
  setupTestDb();
  const hash = bcrypt.hashSync('secret123', 10);
  run(
    `INSERT INTO users (id, username, password, email, fullName, role, roles, position)
     VALUES ('sess-super-1', 'sesssuper', ?, 'sesssuper@test.local', 'Супер Админ', 'super_admin', 'super_admin', 'Директор')`,
    [hash],
  );
  run(
    `INSERT INTO users (id, username, password, email, fullName, role, roles, position)
     VALUES ('sess-worker-1', 'sessworker', ?, 'sessworker@test.local', 'Мария Редактор', 'редактор', 'редактор', 'Редактор')`,
    [hash],
  );
});

app.use('/api/auth', authRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/dashboard', dashboardRoutes);

function superToken() {
  return generateToken({
    id: 'sess-super-1',
    username: 'sesssuper',
    role: 'super_admin',
    roles: ['super_admin'],
  });
}

function bossToken() {
  return generateToken({
    id: 'test-admin-id',
    username: 'testadmin',
    role: 'руководитель',
    roles: ['руководитель'],
  });
}

function workerToken() {
  return generateToken({
    id: 'sess-worker-1',
    username: 'sessworker',
    role: 'редактор',
    roles: ['редактор'],
  });
}

describe('Session Management API (/api/sessions)', () => {
  it('parses user agents accurately into human-readable Russian device labels', () => {
    const chromeWin = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    );
    expect(chromeWin.browser).toBe('Chrome');
    expect(chromeWin.os).toBe('Windows 10/11');
    expect(chromeWin.deviceType).toBe('desktop');
    expect(chromeWin.deviceLabel).toBe('Chrome · Windows 10/11');

    const yaAndroid = parseUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 YaBrowser/24.7.0 Mobile',
    );
    expect(yaAndroid.browser).toBe('Яндекс.Браузер');
    expect(yaAndroid.deviceType).toBe('mobile');

    const safariIphone = parseUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    );
    expect(safariIphone.browser).toBe('Safari');
    expect(safariIphone.deviceType).toBe('mobile');
    expect(safariIphone.os).toContain('iPhone');
  });

  it('strictly restricts /api/sessions endpoints to super_admin (401 unauth, 403 non-super)', async () => {
    const unauth = await request(app).get('/api/sessions');
    expect(unauth.status).toBe(401);

    const bossDenied = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(bossDenied.status).toBe(403);

    const workerDenied = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${workerToken()}`);
    expect(workerDenied.status).toBe(403);

    const revokeDenied = await request(app)
      .post('/api/sessions/revoke-user/sess-worker-1')
      .set('Authorization', `Bearer ${bossToken()}`);
    expect(revokeDenied.status).toBe(403);
  });

  it('tracks user logins with device info and allows super_admin to revoke a single session immediately', async () => {
    const loginDesktop = await request(app)
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36')
      .set('X-Forwarded-For', '10.10.1.25')
      .send({ username: 'sessworker', password: 'secret123', rememberMe: true });
    expect(loginDesktop.status).toBe(200);
    const desktopJwt = loginDesktop.body.data.token;

    const loginMobile = await request(app)
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1')
      .set('X-Forwarded-For', '10.10.1.88')
      .send({ username: 'sessworker', password: 'secret123', rememberMe: false });
    expect(loginMobile.status).toBe(200);
    const mobileJwt = loginMobile.body.data.token;

    // Both tokens work right now (same client IPs)
    const me1 = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.10.1.25').set('Authorization', `Bearer ${desktopJwt}`);
    expect(me1.status).toBe(200);
    const me2 = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.10.1.88').set('Authorization', `Bearer ${mobileJwt}`);
    expect(me2.status).toBe(200);

    // super_admin views active sessions (may also include 1 auto-tracked legacy session from prior 403 check)
    const listRes = await request(app)
      .get('/api/sessions?userId=sess-worker-1&status=active')
      .set('Authorization', `Bearer ${superToken()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.sessions.length).toBeGreaterThanOrEqual(2);
    expect(listRes.body.data.stats.activeSessions).toBeGreaterThanOrEqual(2);

    const mobileSession = listRes.body.data.sessions.find((s: any) => s.deviceType === 'mobile');
    expect(mobileSession).toBeDefined();
    expect(mobileSession.ip).toBe('10.10.1.88');
    expect(mobileSession.userName).toBe('Мария Редактор');

    // Revoke ONLY the mobile session
    const revokeRes = await request(app)
      .delete(`/api/sessions/${mobileSession.id}`)
      .set('Authorization', `Bearer ${superToken()}`);
    expect(revokeRes.status).toBe(200);

    // Mobile token is immediately rejected with SESSION_REVOKED
    const mobileAfter = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${mobileJwt}`);
    expect(mobileAfter.status).toBe(401);
    expect(mobileAfter.body.code).toBe('SESSION_REVOKED');

    // Desktop token still works!
    const desktopAfter = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${desktopJwt}`);
    expect(desktopAfter.status).toBe(200);

    // Revocation is recorded in user activity log
    const actRows = query<any>("SELECT type, description FROM activities WHERE type = 'session_revoked'");
    expect(actRows.length).toBeGreaterThanOrEqual(1);
  });

  it('allows super_admin to revoke ALL sessions of an account (including legacy tokens) and revoke-all-others', async () => {
    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ username: 'sessworker', password: 'secret123' });
    const tok1 = login1.body.data.token;
    const legacyTok = workerToken(); // token generated without sid

    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok1}`)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacyTok}`)).status).toBe(200);

    // Revoke all sessions of worker
    const revAll = await request(app)
      .post('/api/sessions/revoke-user/sess-worker-1')
      .set('Authorization', `Bearer ${superToken()}`);
    expect(revAll.status).toBe(200);
    expect(revAll.body.data.revokedCount).toBeGreaterThanOrEqual(1);

    // Both sid token AND legacy token are now rejected
    const after1 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok1}`);
    expect(after1.status).toBe(401);
    expect(after1.body.code).toBe('SESSION_REVOKED');

    const afterLegacy = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacyTok}`);
    expect(afterLegacy.status).toBe(401);
    expect(afterLegacy.body.code).toBe('SESSION_REVOKED');

    // Worker can log in fresh afterwards
    const freshLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'sessworker', password: 'secret123' });
    expect(freshLogin.status).toBe(200);
    const freshTok = freshLogin.body.data.token;
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${freshTok}`)).status).toBe(200);

    // Super admin logs in with a tracked session and executes revoke-all-others
    const superLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'sesssuper', password: 'secret123' });
    expect(superLogin.status).toBe(200);
    const superSessionJwt = superLogin.body.data.token;

    const revOthers = await request(app)
      .post('/api/sessions/revoke-all-others')
      .set('Authorization', `Bearer ${superSessionJwt}`);
    expect(revOthers.status).toBe(200);
    expect(revOthers.body.data.revokedCount).toBeGreaterThanOrEqual(1);

    // Worker's fresh token is revoked, while super_admin's own session stays valid!
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${freshTok}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${superSessionJwt}`)).status).toBe(200);
  });

  it('marks session revoked when user logs out', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'sessworker', password: 'secret123' });
    expect(loginRes.status).toBe(200);
    const jwt = loginRes.body.data.token;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${jwt}`);
    expect(logoutRes.status).toBe(200);

    const after = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${jwt}`);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('SESSION_REVOKED');
  });
});
