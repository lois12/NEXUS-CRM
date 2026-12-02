import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('038', 'ny2027_results', () => {
  run(`CREATE TABLE IF NOT EXISTS ny2027_results (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    submittedAt TEXT DEFAULT (datetime('now')),
    ip TEXT DEFAULT '',
    userAgent TEXT DEFAULT ''
  )`, [], true);
  run('CREATE UNIQUE INDEX IF NOT EXISTS idx_ny2027_phone ON ny2027_results(phone)', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_ny2027_rank ON ny2027_results(score DESC, submittedAt ASC)', [], true);
});
