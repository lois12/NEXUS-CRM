import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import { publicRegRouter, registrationAuthRouter } from '../routes/registrations';

const BOSS_ID = 'reg-boss-id';
const INFO_ID = 'reg-info-id';
const TOUR_ID = 'reg-tour-id';

const app = express();
app.use(express.json());
app.use('/api/registrations', registrationAuthRouter);
app.use('/api', publicRegRouter);

function tok(id: string, username: string, role: string) {
  return generateToken({ id, username, role, roles: [role] });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  run('ALTER TABLE registrations ADD COLUMN checkinEnabled INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registrations ADD COLUMN showMap INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consent INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentAt TEXT', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentIp TEXT', [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  for (const [id, u, r] of [
    [BOSS_ID, 'regboss', 'руководитель'],
    [INFO_ID, 'reginfo', 'информационный'],
    [TOUR_ID, 'regtour', 'туризм'],
  ]) {
    run(
      `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, u, hash, `${u}@test.local`, u, r, r],
    );
  }
});

describe('Registrations CRUD, CONTROL password RBAC, attendance & exports', () => {
  it('enforces super_admin/руководитель only on control-password and enforces controlAuth gate', async () => {
    const infoTok = tok(INFO_ID, 'reginfo', 'информационный');
    const tourTok = tok(TOUR_ID, 'regtour', 'туризм');
    const bossTok = tok(BOSS_ID, 'regboss', 'руководитель');

    const deniedInfo = await request(app)
      .put('/api/registrations/control-password')
      .set('Authorization', `Bearer ${infoTok}`)
      .send({ password: '123456' });
    expect(deniedInfo.status).toBe(403);

    const deniedTour = await request(app)
      .put('/api/registrations/control-password')
      .set('Authorization', `Bearer ${tourTok}`)
      .send({ password: null });
    expect(deniedTour.status).toBe(403);

    const setPw = await request(app)
      .put('/api/registrations/control-password')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ password: 'secret99' });
    expect(setPw.status).toBe(200);

    const status = await request(app).get('/api/control/status');
    expect(status.status).toBe(200);
    expect(status.body.data.passwordRequired).toBe(true);

    const unauth = await request(app).get('/api/control/registrations');
    expect(unauth.status).toBe(401);

    const wrongPw = await request(app).post('/api/control/auth').send({ password: 'wrong' });
    expect(wrongPw.status).toBe(401);

    const okPw = await request(app).post('/api/control/auth').send({ password: 'secret99' });
    expect(okPw.status).toBe(200);
    expect(okPw.body.data.token).toBeTruthy();

    const withTok = await request(app)
      .get('/api/control/registrations')
      .set('Authorization', `Bearer ${okPw.body.data.token}`);
    expect(withTok.status).toBe(200);

    await request(app)
      .put('/api/registrations/control-password')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ password: null });
  });

  it('handles CRUD, RBAC on cancel/toggleAttended, time window, CSV/PDF blur export, and cascade delete', async () => {
    const bossTok = tok(BOSS_ID, 'regboss', 'руководитель');
    const tourTok = tok(TOUR_ID, 'regtour', 'туризм');

    const created = await request(app)
      .post('/api/registrations')
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ title: 'Форум Нор', organizer: 'Команда', status: 'active', maxParticipants: 20 });
    expect(created.status).toBe(201);
    const regId = created.body.data.id;
    const regRow = get('SELECT publicSlug FROM registrations WHERE id = ?', [regId]) as any;
    expect(regRow.publicSlug).toBeTruthy();

    const s1 = await request(app)
      .post(`/api/reg/${regRow.publicSlug}`)
      .send({ contactLastName: 'Петров', contactFirstName: 'Пётр', contactPatronymic: 'Сергеевич', contactPhone: '+79991112244', contactEmail: 'petrov@test.ru', consent: true });
    expect(s1.status).toBe(201);

    const s2 = await request(app)
      .post(`/api/reg/${regRow.publicSlug}`)
      .send({ contactLastName: 'Сидоров', contactFirstName: 'Иван', contactPhone: '+79995556677', contactEmail: 'sidorov@test.ru', consent: true });
    expect(s2.status).toBe(201);

    const subs = (await request(app).get(`/api/registrations/${regId}/participants`).set('Authorization', `Bearer ${bossTok}`)).body.data;
    expect(subs).toHaveLength(2);
    const sub1Id = subs[0].id;
    const sub2Id = subs[1].id;

    const guestTok = tok('reg-guest-id', 'regguest', 'гость');
    const guestCancel = await request(app)
      .delete(`/api/registrations/submissions/${sub2Id}`)
      .set('Authorization', `Bearer ${guestTok}`);
    expect(guestCancel.status).toBe(403);

    const unauthCancel = await request(app)
      .delete(`/api/registrations/submissions/${sub2Id}`);
    expect(unauthCancel.status).toBe(401);

    const tourAttended = await request(app)
      .post(`/api/registrations/${regId}/participants/${sub2Id}/attended`)
      .set('Authorization', `Bearer ${tourTok}`);
    expect(tourAttended.status).toBe(200);
    expect(tourAttended.body.data.attended).toBe(1);

    const att = await request(app)
      .post(`/api/registrations/${regId}/participants/${sub1Id}/attended`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(att.status).toBe(200);
    expect(att.body.data.attended).toBe(1);

    const cancelSub2 = await request(app)
      .delete(`/api/registrations/submissions/${sub2Id}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(cancelSub2.status).toBe(200);

    const csv = await request(app)
      .get(`/api/registrations/${regId}/submissions/export`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(csv.status).toBe(200);
    expect(csv.text || csv.body.toString()).toContain('Петров');

    const pdfBlur = await request(app)
      .get(`/api/registrations/${regId}/submissions/export-pdf?blur=1`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(pdfBlur.status).toBe(200);
    expect(pdfBlur.text).not.toContain('Петров');
    expect(pdfBlur.text).not.toContain('Пётр');
    expect(pdfBlur.text).not.toContain('Сергеевич');
    expect(pdfBlur.text).not.toContain('+79991112244');

    const futureStart = new Date(Date.now() + 7200_000).toISOString();
    await request(app)
      .put(`/api/registrations/${regId}`)
      .set('Authorization', `Bearer ${bossTok}`)
      .send({ registrationStart: futureStart });
    const earlySub = await request(app)
      .post(`/api/reg/${regRow.publicSlug}`)
      .send({ contactLastName: 'Ранний', contactFirstName: 'Гость', contactPhone: '+79990001199', consent: true });
    expect(earlySub.status).toBe(400);

    const del = await request(app)
      .delete(`/api/registrations/${regId}`)
      .set('Authorization', `Bearer ${bossTok}`);
    expect(del.status).toBe(200);
    expect(get('SELECT COUNT(*) as c FROM registration_submissions WHERE registrationId = ?', [regId])?.c).toBe(0);
  });
});
