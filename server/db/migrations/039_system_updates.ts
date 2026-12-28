import { register } from '../migrator';
import { run } from '../database';

// Additive only — never drops or alters existing tables/columns (VPS DB safety)
register('047', 'system_updates', () => {
  run(`
    CREATE TABLE IF NOT EXISTS system_updates (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL DEFAULT 'feature',
      content TEXT NOT NULL,
      updateDate TEXT DEFAULT (datetime('now')),
      createdBy TEXT,
      createdByName TEXT DEFAULT '',
      isPinned INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now'))
    )
  `, [], true);
  run('CREATE INDEX IF NOT EXISTS idx_system_updates_date ON system_updates(updateDate DESC, createdAt DESC)', [], true);
});
