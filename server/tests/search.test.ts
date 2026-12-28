import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import searchRoutes from '../routes/search';
import { generateToken } from '../middleware/auth';
import { setupTestDb } from './helpers/testDb';
import { run } from '../db/database';

const app = express();
app.use(express.json());

beforeAll(() => {
  setupTestDb();
  // Ensure tables used by searchController exist in test DB
  run(`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT DEFAULT '', status TEXT DEFAULT 'active', responsiblePerson TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now')))`, [], true);
  run(`CREATE TABLE IF NOT EXISTS project_documents (id TEXT PRIMARY KEY, projectId TEXT, fileName TEXT, filePath TEXT, fileSize INTEGER DEFAULT 0, mimeType TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now')))`, [], true);
  run(`CREATE TABLE IF NOT EXISTS lists (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '')`, [], true);
  run(`CREATE TABLE IF NOT EXISTS list_entries (id TEXT PRIMARY KEY, listId TEXT, lastName TEXT DEFAULT '', firstName TEXT DEFAULT '', patronymic TEXT DEFAULT '', phone TEXT DEFAULT '', email TEXT DEFAULT '', comment TEXT DEFAULT '', deleted INTEGER DEFAULT 0)`, [], true);
  run(`CREATE TABLE IF NOT EXISTS widgets (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT DEFAULT '', category TEXT DEFAULT '', folder TEXT DEFAULT '', createdBy TEXT)`, [], true);
  run(`CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT, status TEXT DEFAULT 'planned', location TEXT DEFAULT '', description TEXT DEFAULT '', responsiblePerson TEXT DEFAULT '', createdBy TEXT)`, [], true);

  run(`CREATE TABLE IF NOT EXISTS surveys (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', createdBy TEXT)`, [], true);
  run(`CREATE TABLE IF NOT EXISTS ny2027_results (id TEXT PRIMARY KEY, name TEXT, phone TEXT, score INTEGER DEFAULT 0)`, [], true);
  run(`INSERT OR REPLACE INTO projects (id, title, description, status, responsiblePerson) VALUES ('proj-ethnos', 'Пять культур и этносов Таймыра', 'Описание проекта про народы Севера', 'active', 'Иванов')`);
  run(`INSERT OR REPLACE INTO events (id, title, location) VALUES ('ev-ethnos', 'Фестиваль пяти этносов', 'Норильск')`);
  run(`INSERT OR REPLACE INTO lists (id, name, description, createdBy) VALUES ('list-1', 'Список: пять этносов Таймыра', 'Контакты', 'test-admin-id')`);
  run(`INSERT OR REPLACE INTO widgets (id, title, category, createdBy) VALUES ('w-1', 'Виджет пять этносов', 'Туризм', 'test-admin-id')`);
});

app.use('/api/search', searchRoutes);

function tokenFor(role: string, id = 'test-admin-id') {
  return generateToken({ id, username: 'testadmin', role, roles: [role] });
}

describe('Global Search API', () => {
  it('finds project using multi-word query with split stems and typos ("пять этносв..")', async () => {
    const res = await request(app)
      .get('/api/search?q=' + encodeURIComponent('пять этносв..'))
      .set('Authorization', `Bearer ${tokenFor('super_admin')}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const types = res.body.data.map((r: any) => r.type);
    expect(types).toContain('project');
    expect(types).toContain('event');
    expect(types).toContain('list');
    expect(types).toContain('widget');
    const proj = res.body.data.find((r: any) => r.type === 'project');
    expect(proj.title).toBe('Пять культур и этносов Таймыра');
    expect(proj.link).toContain('/projects?q=');
  });

  it('allows информационный and туризм roles to find projects and events', async () => {
    for (const role of ['информационный', 'туризм']) {
      const res = await request(app)
        .get('/api/search?q=' + encodeURIComponent('пять этносв..'))
        .set('Authorization', `Bearer ${tokenFor(role)}`);

      expect(res.status).toBe(200);
      const types = res.body.data.map((r: any) => r.type);
      expect(types).toContain('project');
      expect(types).toContain('event');
    }
  });

  it('finds Мандариновая бойня by name and visit-norilsk keyword', async () => {
    const res = await request(app)
      .get('/api/search?q=' + encodeURIComponent('мандарин'))
      .set('Authorization', `Bearer ${tokenFor('информационный')}`);

    expect(res.status).toBe(200);
    const act = res.body.data.find((r: any) => r.type === 'activity');
    expect(act).toBeTruthy();
    expect(act.title).toContain('Мандариновая бойня');
    expect(act.link).toBe('/ny2027/mandarins');
  });
});
