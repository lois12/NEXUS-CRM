import { register } from '../migrator';
import { run } from '../database';

// Additive only — never drops or alters existing columns (VPS DB safety)
register('045', 'activities_meta', () => {
  run('ALTER TABLE activities ADD COLUMN module TEXT', [], true);
  run('ALTER TABLE activities ADD COLUMN actorName TEXT', [], true);
  run('ALTER TABLE activities ADD COLUMN ip TEXT', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_activities_created ON activities(createdAt DESC)', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(userId, createdAt DESC)', [], true);
  run('CREATE INDEX IF NOT EXISTS idx_activities_module ON activities(module, createdAt DESC)', [], true);
});
