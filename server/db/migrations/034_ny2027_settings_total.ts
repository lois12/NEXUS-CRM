import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('042', 'ny2027_settings_total', () => {
  run(`ALTER TABLE ny2027_settings ADD COLUMN mandarinsTotal INTEGER`, [], true);
});
