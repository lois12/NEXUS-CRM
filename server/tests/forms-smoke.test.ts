import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { setupTestDb, TEST_ADMIN_PASS } from './helpers/testDb';
import { run, get } from '../db/database';
import { generateToken } from '../middleware/auth';
import surveyRoutes, { publicRouter as publicSurveyRouter } from '../routes/surveys';
import quizRoutes, { publicRouter as publicQuizRouter } from '../routes/quizzes';
import { publicRegRouter, registrationAuthRouter } from '../routes/registrations';

const SUPER_ID = 'forms-super-id';

const app = express();
app.use(express.json());

app.use('/api', publicSurveyRouter);
app.use('/api/surveys', surveyRoutes);
app.use('/api', publicQuizRouter);
app.use('/api/quizzes', quizRoutes);
app.use('/api/registrations', registrationAuthRouter);
app.use('/api', publicRegRouter);

function superToken() {
  return generateToken({ id: SUPER_ID, username: 'formsuper', role: 'super_admin', roles: ['super_admin'] });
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
      isAnonymous INTEGER DEFAULT 0,
      isPublic INTEGER DEFAULT 0,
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
      required INTEGER DEFAULT 0,
      position INTEGER DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);
  run(`
    CREATE TABLE IF NOT EXISTS survey_responses (
      id TEXT PRIMARY KEY,
      surveyId TEXT NOT NULL,
      deviceId TEXT NOT NULL,
      contactName TEXT DEFAULT '',
      contactPhone TEXT DEFAULT '',
      contactEmail TEXT DEFAULT '',
      answers TEXT NOT NULL DEFAULT '{}',
      consent INTEGER DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now')),
      UNIQUE(surveyId, deviceId)
    )
  `, [], true);
  run('ALTER TABLE registrations ADD COLUMN checkinEnabled INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registrations ADD COLUMN showMap INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consent INTEGER DEFAULT 1', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentAt TEXT', [], true);
  run('ALTER TABLE registration_submissions ADD COLUMN consentIp TEXT', [], true);

  const hash = bcrypt.hashSync(TEST_ADMIN_PASS, 10);
  run(
    `INSERT OR REPLACE INTO users (id, username, password, email, fullName, role, roles)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [SUPER_ID, 'formsuper', hash, 'formsuper@smoke.local', 'Form Super', 'super_admin', 'super_admin'],
  );
});

describe('Surveys smoke tests', () => {
  it('public stats work for scheduled (isPublic=0) and completed surveys, return 404 for draft', async () => {
    const schedId = uuidv4();
    const draftId = uuidv4();
    const qId = uuidv4();
    const future = new Date(Date.now() + 3600_000).toISOString();

    run(
      `INSERT INTO surveys (id, name, status, isPublic, opensAt, publicSlug, createdBy) VALUES (?, 'Scheduled Survey', 'scheduled', 0, ?, 'sched-stats-slug', ?)`,
      [schedId, future, SUPER_ID],
    );
    run(
      `INSERT INTO survey_questions (id, surveyId, type, title, options, required, position) VALUES (?, ?, 'choice', 'Q1', '["Да","Нет"]', 1, 0)`,
      [qId, schedId],
    );
    run(
      `INSERT INTO surveys (id, name, status, isPublic, publicSlug, createdBy) VALUES (?, 'Draft Survey', 'draft', 0, 'draft-stats-slug', ?)`,
      [draftId, SUPER_ID],
    );

    const schedStats = await request(app).get('/api/surveys/public/sched-stats-slug/stats');
    expect(schedStats.status).toBe(200);
    expect(schedStats.body.data.name).toBe('Scheduled Survey');

    const draftStats = await request(app).get('/api/surveys/public/draft-stats-slug/stats');
    expect(draftStats.status).toBe(404);

    const noConsent = await request(app)
      .post('/api/surveys/public/sched-stats-slug/submit')
      .send({ deviceId: 'dev-s1', consent: false, answers: { [qId]: 'Да' } });
    expect(noConsent.status).toBe(400);
  });

  it('setStatus reopens closed-by-date survey, rejects javascript: thanksRedirectUrl, escapes PDF options', async () => {
    const sid = uuidv4();
    const qid = uuidv4();
    const past = new Date(Date.now() - 3600_000).toISOString();

    run(
      `INSERT INTO surveys (id, name, status, isPublic, closesAt, publicSlug, createdBy) VALUES (?, 'Closed Survey', 'published', 1, ?, 'closed-slug', ?)`,
      [sid, past, SUPER_ID],
    );
    run(
      `INSERT INTO survey_questions (id, surveyId, type, title, options, required, position) VALUES (?, ?, 'choice', 'XSS?', '["<script>alert(1)</script>","Ок"]', 0, 0)`,
      [qid, sid],
    );

    const reopen = await request(app)
      .post(`/api/surveys/${sid}/status`)
      .set('Authorization', `Bearer ${superToken()}`)
      .send({ status: 'published' });
    expect(reopen.status).toBe(200);
    expect(reopen.body.data.status).toBe('published');
    expect(reopen.body.data.closesAt).toBeNull();

    const badRedirect = await request(app)
      .put(`/api/surveys/${sid}`)
      .set('Authorization', `Bearer ${superToken()}`)
      .send({ thanksRedirectUrl: 'javascript:alert(1)' });
    expect(badRedirect.status).toBe(400);

    const pdf = await request(app)
      .get(`/api/surveys/${sid}/export/pdf`)
      .set('Authorization', `Bearer ${superToken()}`);
    expect(pdf.status).toBe(200);
    expect(pdf.text).not.toContain('<script>alert(1)</script>');
    expect(pdf.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('Quizzes smoke tests', () => {
  it('saveQuestions preserves existing quiz_answers, upcoming hides questions, public results block draft & mask names', async () => {
    const qid = uuidv4();
    const q1 = uuidv4();
    const partId = uuidv4();
    const ansId = uuidv4();
    const future = new Date(Date.now() + 3600_000).toISOString();

    run(
      `INSERT INTO quizzes (id, title, publicSlug, status, startsAt, createdBy) VALUES (?, 'Quiz Smoke', 'quiz-smoke-up', 'scheduled', ?, ?)`,
      [qid, future, SUPER_ID],
    );
    run(
      `INSERT INTO quiz_questions (id, quizId, type, text, points, position, correctText) VALUES (?, ?, 'open', 'Столица?', 1, 0, 'Норильск|')`,
      [q1, qid],
    );
    run(
      `INSERT INTO quiz_participants (id, quizId, lastName, firstName, patronymic, score, totalPoints, durationMs, startedAt, finishedAt, deviceId)
       VALUES (?, ?, 'Иванов', 'Иван', 'Иванович', 1, 1, 4000, datetime('now'), datetime('now'), 'dev-fin')`,
      [partId, qid],
    );
    run(
      `INSERT INTO quiz_answers (id, participantId, questionId, answerText, selectedOptionIds, isCorrect, points)
       VALUES (?, ?, ?, 'Норильск', '[]', 1, 1)`,
      [ansId, partId, q1],
    );

    const pubUp = await request(app).get('/api/quizzes/public/quiz-smoke-up?deviceId=dev-x');
    expect(pubUp.status).toBe(200);
    expect(pubUp.body.data.phase).toBe('upcoming');
    expect(pubUp.body.data.questions).toEqual([]);

    // Upcoming quiz must NOT expose public results yet
    const upRes = await request(app).get('/api/quizzes/public/quiz-smoke-up/results');
    expect(upRes.status).toBe(404);

    const saveQ = await request(app)
      .put(`/api/quizzes/${qid}/questions`)
      .set('Authorization', `Bearer ${superToken()}`)
      .send({ questions: [{ id: q1, type: 'open', text: 'Столица Таймыра?', correctText: 'Норильск|', points: 1, options: [] }] });
    expect(saveQ.status).toBe(200);
    const remainingAns = get('SELECT COUNT(*) as c FROM quiz_answers WHERE id = ?', [ansId])?.c;
    expect(remainingAns).toBe(1);

    // Open quiz (no future startsAt) returns public results with masked names and without unfinished rows
    run(`UPDATE quizzes SET startsAt = NULL WHERE id = ?`, [qid]);
    run(
      `INSERT INTO quiz_participants (id, quizId, lastName, firstName, score, totalPoints, durationMs, startedAt, finishedAt, deviceId)
       VALUES (?, ?, 'Незавершённый', 'Зомби', 0, 1, 0, datetime('now'), NULL, 'dev-zombie')`,
      [uuidv4(), qid],
    );
    const pubRes = await request(app).get('/api/quizzes/public/quiz-smoke-up/results');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data).toHaveLength(1);
    expect(pubRes.body.data[0].lastName).not.toBe('Иванов');
    expect(pubRes.body.data[0].lastName).toMatch(/[•*]/);
    expect(pubRes.body.data[0].firstName).toBe('И.');

    const draftQuizId = uuidv4();
    run(`INSERT INTO quizzes (id, title, publicSlug, status, createdBy) VALUES (?, 'Draft Q', 'draft-q-slug', 'draft', ?)`, [draftQuizId, SUPER_ID]);
    const draftRes = await request(app).get('/api/quizzes/public/draft-q-slug/results');
    expect(draftRes.status).toBe(404);

    const openQuizId = uuidv4();
    const openQId = uuidv4();
    const unfinishedPid = uuidv4();
    run(`INSERT INTO quizzes (id, title, publicSlug, status, createdBy) VALUES (?, 'Open Q', 'open-resume-slug', 'active', ?)`, [openQuizId, SUPER_ID]);
    run(`INSERT INTO quiz_questions (id, quizId, type, text, points, position, correctText) VALUES (?, ?, 'open', 'Q', 1, 0, 'Ответ')`, [openQId, openQuizId]);
    run(
      `INSERT INTO quiz_participants (id, quizId, lastName, firstName, startedAt, finishedAt, deviceId)
       VALUES (?, ?, 'Петров', 'Пётр', datetime('now'), NULL, 'dev-res')`,
      [unfinishedPid, openQuizId],
    );

    const resumed = await request(app).get('/api/quizzes/public/open-resume-slug?deviceId=dev-res&resume=1');
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.alreadyParticipated).toBe(false);
    expect(resumed.body.data.pendingParticipantId).toBe(unfinishedPid);
    expect(resumed.body.data.questions.length).toBe(1);

    const wrongSub = await request(app)
      .post('/api/quizzes/public/open-resume-slug/submit')
      .send({ participantId: unfinishedPid, lastName: 'Петров', firstName: 'Пётр', deviceId: 'dev-res', consent: true, answers: [{ questionId: openQId, answerText: 'Совсем другое', selectedOptionIds: [] }] });
    expect(wrongSub.status).toBe(201);
    expect(wrongSub.body.data.score).toBe(0);
  });
});

describe('Registrations smoke tests', () => {
  it('aligns stats contract, sets attended=1 on check-in, strips cancelToken on checkin-code, respects showIf & waitlist promotion', async () => {
    const regId = uuidv4();
    const fTrigger = uuidv4();
    const fHiddenReq = uuidv4();

    run(
      `INSERT INTO registrations (id, title, status, publicSlug, maxParticipants, waitlistEnabled, createdBy)
       VALUES (?, 'Reg Smoke', 'active', 'reg-smoke-slug', 1, 1, ?)`,
      [regId, SUPER_ID],
    );
    run(
      `INSERT INTO registration_fields (id, registrationId, type, label, required, options, settings, position)
       VALUES (?, ?, 'select', 'Нужен трансфер?', 1, '["Да","Нет"]', '{}', 0)`,
      [fTrigger, regId],
    );
    run(
      `INSERT INTO registration_fields (id, registrationId, type, label, required, options, settings, position)
       VALUES (?, ?, 'text', 'Адрес подачи', 1, '[]', ?, 1)`,
      [fHiddenReq, regId, JSON.stringify({ showIf: { fieldId: fTrigger, value: 'Да' } })],
    );

    const sub1 = await request(app)
      .post('/api/reg/reg-smoke-slug')
      .send({
        contactLastName: 'Смирнов', contactFirstName: 'Алексей', contactPhone: '+79991110001', consent: true,
        answers: { [fTrigger]: 'Нет' },
      });
    expect(sub1.status).toBe(201);
    const s1 = get('SELECT * FROM registration_submissions WHERE registrationId = ?', [regId]) as any;
    expect(s1.status).toBe('registered');

    const sub2 = await request(app)
      .post('/api/reg/reg-smoke-slug')
      .send({
        contactLastName: 'Кузнецов', contactFirstName: 'Борис', contactPhone: '+79991110002', consent: true,
        answers: { [fTrigger]: 'Нет' },
      });
    expect(sub2.status).toBe(201);
    const s2 = get("SELECT * FROM registration_submissions WHERE registrationId = ? AND status = 'waitlist'", [regId]) as any;
    expect(s2).toBeTruthy();

    const stats = await request(app)
      .get(`/api/registrations/${regId}/stats`)
      .set('Authorization', `Bearer ${superToken()}`);
    expect(stats.status).toBe(200);
    expect(stats.body.data.total).toBe(2);
    expect(stats.body.data.registered).toBe(1);
    expect(stats.body.data.waitlist).toBe(1);
    expect(Array.isArray(stats.body.data.dailyTrend)).toBe(true);

    const byCode = await request(app).get(`/api/reg/checkin-code/${regId}/${s1.confirmCode}`);
    expect(byCode.status).toBe(200);
    expect(byCode.body.data.cancelToken).toBeUndefined();

    const checkin = await request(app).post(`/api/reg/checkin/${s1.checkinToken}`);
    expect(checkin.status).toBe(200);
    expect(checkin.body.data.attended).toBe(1);
    expect(checkin.body.data.status).toBe('confirmed');

    const del = await request(app)
      .delete(`/api/registrations/submissions/${s1.id}/delete`)
      .set('Authorization', `Bearer ${superToken()}`);
    expect(del.status).toBe(200);
    const promoted = get('SELECT status FROM registration_submissions WHERE id = ?', [s2.id]) as any;
    expect(['registered', 'confirmed']).toContain(promoted.status);
  });
});
