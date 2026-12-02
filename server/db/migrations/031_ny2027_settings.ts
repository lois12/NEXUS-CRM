import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('039', 'ny2027_settings', () => {
  run(`CREATE TABLE IF NOT EXISTS ny2027_settings (
    id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    startsAt TEXT,
    endsAt TEXT,
    round INTEGER NOT NULL DEFAULT 1,
    updatedAt TEXT DEFAULT (datetime('now'))
  )`, [], true);
  run(`INSERT OR IGNORE INTO ny2027_settings (id, enabled, startsAt, endsAt, round)
       VALUES ('default', 1, NULL, NULL, 1)`, [], true);
});
