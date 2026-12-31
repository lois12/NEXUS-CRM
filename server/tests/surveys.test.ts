import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import surveyRoutes, { publicRouter as publicSurveyRouter } from '../routes/surveys';

const SUPER_ID = 'surv-super-id';
const INFO_ID = 'surv-info-id';

const app = express();
app.use(express.json());
app.use('/api', publicSurveyRouter);
app.use('/api/surveys', surveyRoutes);

function superToken() {
  return generateToken({ id: SUPER_ID, username: 'survsuper', role: 'super_admin', roles: ['super_admin'] });
}

beforeAll(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  setupTestDb();

  run(`
    CREATE TABLE IF NOT EXISTS surveys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      imageUrl TEXT DEFAULT '',
      isAnonymous INTEGER NOT NULL DEFAULT 0,
      isPublic INTEGER NOT NULL DEFAULT 0,
      status TEXT DEFAULT 'draft',
      opensAt TEXT,
      closesAt TEXT,
      closedAt TEXT,
      publicSlug TEXT UNIQUE,
      thanksText TEXT DEFAULT '',
      thanksRedirectUrl TEXT DEFAULT '',
      createdBy TEXT,
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);
  run(`
    CREATE TABLE IF NOT EXISTS survey_questions (
      id TEXT PRIMARY KEY,
      surveyId TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'choice',
      title TEXT NOT NULL,
      options TEXT DEFAULT '[]',
      required INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);
  run(`
    CREATE TABLE IF NOT EXISTS survey_responses (
      id TEXT PRIMARY KEY,
      surveyId TEXT NOT NULL,
      deviceId TEXT NOT NULL DEFAULT '',
      userId TEXT,
      contactName TEXT DEFAULT '',
      contactPhone TEXT DEFAULT '',
      contactEmail TEXT DEFAULT '',
      answers TEXT NOT NULL DEFAULT '{}',
      consent INTEGER DEFAULT 0,
      consentAt TEXT,
      consentIp TEXT,
      createdAt TEXT DEFAULT (datetime('now')),
      UNIQUE(surveyId, deviceId)
    )
  `, [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [SUPER_ID, 'survsuper', hash, 'survsuper@test.local', 'Surv Super', 'super_admin', 'super_admin'],
  );
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [INFO_ID, 'survinfo', hash, 'survinfo@test.local', 'Surv Info', 'информационный', 'информационный'],
  );
});

describe('Surveys full CRUD, status, public flow, and exports', () => {
  it('creates survey, adds/reorders questions, prevents double vote per device, shows non-anonymous respondent details', async () => {
    const token = superToken();

    const created = await request(app)
      .post('/api/surveys')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Опрос команды', description: 'Проверка', isAnonymous: false });
    expect(created.status).toBe(201);
    const sid = created.body.data.id;

    const q1Res = await request(app)
      .post(`/api/surveys/${sid}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'choice', title: 'Оцените работу', options: ['Отлично', 'Хорошо', 'Плохо'], required: true });
    expect(q1Res.status).toBe(201);
    const q1Id = q1Res.body.data.id;

    const q2Res = await request(app)
      .post(`/api/surveys/${sid}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'open', title: 'Пожелания', options: [], required: false });
    expect(q2Res.status).toBe(201);
    const q2Id = q2Res.body.data.id;

    const reorder = await request(app)
      .put(`/api/surveys/${sid}/questions-reorder`)
      .set('Authorization', `Bearer ${token}`)
      .send({ order: [q2Id, q1Id] });
    expect(reorder.status).toBe(200);

    const slugRes = await request(app)
      .post(`/api/surveys/${sid}/ensure-slug`)
      .set('Authorization', `Bearer ${token}`);
    expect(slugRes.status).toBe(200);
    const slug = slugRes.body.data.publicSlug;
    expect(slug).toBeTruthy();

    await request(app)
      .post(`/api/surveys/${sid}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'published' });

    const sub1 = await request(app)
      .post(`/api/surveys/public/${encodeURIComponent(slug)}/submit`)
      .send({
        deviceId: 'dev-one',
        contactName: 'Иванов Иван',
        contactPhone: '+79991112233',
        contactEmail: 'ivanov@nexus.ru',
        consent: true,
        answers: { [q1Id]: 'Отлично', [q2Id]: 'Всё супер' },
      });
    expect(sub1.status).toBe(201);

    const dupSub = await request(app)
      .post(`/api/surveys/public/${encodeURIComponent(slug)}/submit`)
      .send({
        deviceId: 'dev-one',
        contactName: 'Иванов Иван',
        contactPhone: '+79991112233',
        contactEmail: 'ivanov@nexus.ru',
        consent: true,
        answers: { [q1Id]: 'Плохо', [q2Id]: 'Другое' },
      });
    expect(dupSub.status).toBe(400);
    expect(dupSub.body.error).toMatch(/уже проходили/i);

    const stats = await request(app)
      .get(`/api/surveys/${sid}/stats`)
      .set('Authorization', `Bearer ${token}`);
    expect(stats.status).toBe(200);
    expect(stats.body.data.responseCount).toBe(1);
    expect(stats.body.data.responses[0].contactName).toBe('Иванов Иван');
    const openQStat = stats.body.data.stats.find((x: any) => x.id === q2Id);
    expect(openQStat.openAnswersDetailed?.[0]?.author).toBe('Иванов Иван');

    const dup = await request(app)
      .post(`/api/surveys/${sid}/duplicate`)
      .set('Authorization', `Bearer ${token}`);
    expect(dup.status).toBe(201);
    const dupId = dup.body.data.id;
    const dupFull = await request(app)
      .get(`/api/surveys/${dupId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(dupFull.body.data.questions).toHaveLength(2);
    expect(dupFull.body.data.status).toBe('draft');

    const csv = await request(app)
      .get(`/api/surveys/${sid}/export/csv`)
      .set('Authorization', `Bearer ${token}`);
    expect(csv.status).toBe(200);
    expect(csv.text || csv.body.toString()).toContain('Иванов Иван');

    const html = await request(app)
      .get(`/api/surveys/${sid}/export/html`)
      .set('Authorization', `Bearer ${token}`);
    expect(html.status).toBe(200);
    expect(html.text).toContain('Иванов Иван');

    const del = await request(app)
      .delete(`/api/surveys/${sid}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(200);
    expect(get('SELECT COUNT(*) as c FROM survey_questions WHERE surveyId = ?', [sid])?.c).toBe(0);
    expect(get('SELECT COUNT(*) as c FROM survey_responses WHERE surveyId = ?', [sid])?.c).toBe(0);
  });

  it('scheduled survey blocks early submit before opensAt and auto-closes after closesAt', async () => {
    const sid = uuidv4();
    const qid = uuidv4();
    const future = new Date(Date.now() + 3600_000).toISOString();

    run(
      `INSERT INTO surveys (id, name, isAnonymous, isPublic, status, opensAt, publicSlug, createdBy)
       VALUES (?, 'Future Survey', 1, 0, 'scheduled', ?, 'future-survey-slug', ?)`,
      [sid, future, SUPER_ID],
    );
    run(
      `INSERT INTO survey_questions (id, surveyId, type, title, options, required, position)
       VALUES (?, ?, 'choice', 'Вопрос', '["Да","Нет"]', 1, 0)`,
      [qid, sid],
    );

    const pub = await request(app).get('/api/surveys/public/future-survey-slug');
    expect(pub.status).toBe(200);
    expect(pub.body.data.mode).toBe('scheduled');
    expect(pub.body.data.opensAt).toBeTruthy();

    const early = await request(app)
      .post('/api/surveys/public/future-survey-slug/submit')
      .send({ deviceId: 'dev-early', consent: true, answers: { [qid]: 'Да' } });
    expect(early.status).toBe(400);

    const past = new Date(Date.now() - 60_000).toISOString();
    run(`UPDATE surveys SET status = 'published', opensAt = NULL, closesAt = ? WHERE id = ?`, [past, sid]);
    const closedPub = await request(app).get('/api/surveys/public/future-survey-slug');
    expect(closedPub.status).toBe(200);
    expect(closedPub.body.data.mode).toBe('completed');

    const lateSub = await request(app)
      .post('/api/surveys/public/future-survey-slug/submit')
      .send({ deviceId: 'dev-late', consent: true, answers: { [qid]: 'Да' } });
    expect(lateSub.status).toBe(400);
  });

  it('togglePublish on auto-opened scheduled survey unpublishes it to draft', async () => {
    const token = superToken();
    const sid = uuidv4();
    const pastStart = new Date(Date.now() - 60_000).toISOString();

    run(
      `INSERT INTO surveys (id, name, isAnonymous, isPublic, status, opensAt, publicSlug, createdBy)
       VALUES (?, 'Auto Opened', 1, 0, 'scheduled', ?, 'auto-opened-slug', ?)`,
      [sid, pastStart, SUPER_ID],
    );

    const tog = await request(app)
      .post(`/api/surveys/${sid}/toggle-publish`)
      .set('Authorization', `Bearer ${token}`);
    expect(tog.status).toBe(200);
    expect(tog.body.data.status).toBe('draft');
  });
});
