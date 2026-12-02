import { register } from '../migrator';
import { run } from '../database';

// Additive only — never touches existing tables (VPS DB safety)
register('040', 'ny2027_results_time', () => {
  run(`ALTER TABLE ny2027_results ADD COLUMN durationMs INTEGER`, [], true);
  run(`ALTER TABLE ny2027_results ADD COLUMN startedAt TEXT`, [], true);
  run(`ALTER TABLE ny2027_results ADD COLUMN finishedAt TEXT`, [], true);
});
