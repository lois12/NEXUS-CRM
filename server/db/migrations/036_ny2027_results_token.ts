import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('044', 'ny2027_results_token', () => {
  run(`ALTER TABLE ny2027_results ADD COLUMN tokenIssuedAt TEXT`, [], true);
});
