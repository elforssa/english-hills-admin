// Editable lists (plan EDL-r2), invariant 9: a synthetic second centre shows only itself.
// Database side (this pull request): scripts/test-lists-second-centre.sql, run here on the local
// stack, builds the second centre's lists through the director's commands and runs the rules,
// a payment with its enrollment and receipt, course dates, the year close and the « enfant » rule
// on them. The application's helpers join this script in the second pull request, when they exist.
//   node scripts/test-lists-second-centre.mjs   (LISTS_DB_PORT, default 54322)
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { assertLocalStack } from './lib/local-stack.mjs';

const port = process.env.LISTS_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const r = spawnSync('psql', ['-X', '-q', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1',
  '-f', resolve('scripts/test-lists-second-centre.sql')], { encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' } });
process.stdout.write(r.stdout);
process.stderr.write(r.stderr);
if (r.status !== 0 || !/PASS test-lists-second-centre\.sql/.test(r.stdout)) {
  console.error('FAIL second centre (database)');
  process.exit(1);
}
console.log('PASS second centre (database); helpers: second pull request');
