import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('041', 'ny2027_settings_decor', () => {
  run(`ALTER TABLE ny2027_settings ADD COLUMN decor TEXT`, [], true);
});
