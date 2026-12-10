import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('043', 'ny2027_settings_flag_minutes', () => {
  run(`ALTER TABLE ny2027_settings ADD COLUMN flagMinutes INTEGER`, [], true);
});
