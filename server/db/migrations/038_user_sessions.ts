import { register } from '../migrator';
import { run } from '../database';

// Additive only — never drops or alters existing columns (VPS DB safety)
register('046', 'user_sessions', () => {
  run(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      tokenHash TEXT,
      deviceLabel TEXT NOT NULL DEFAULT 'Неизвестное устройство',
      deviceType TEXT NOT NULL DEFAULT 'desktop',
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      userAgent TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      loginMethod TEXT NOT NULL DEFAULT 'password',
      rememberMe INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT DEFAULT (datetime('now')),
      lastActiveAt TEXT DEFAULT (datetime('now')),
      expiresAt TEXT,
      revokedAt TEXT,
      revokedBy TEXT,
      revokeReason TEXT DEFAULT '',
      FOREIGN KEY (userId) REFERENCES users(id)
    )
  `, [], true);
  run('CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(userId, lastActiveAt DESC)', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions(revokedAt, expiresAt)', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(tokenHash)', [], true);
  run('ALTER TABLE users ADD COLUMN sessionsRevokedBefore TEXT', [], true);
});
