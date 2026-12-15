// Group G (plan BRC-r3, D7 = A): scripts/render-auth-templates.mjs for English Hills' seed
// writes supabase/templates/*.html and the subjects of supabase/config.toml byte for byte;
// with another identity none of English Hills' values remains. Nothing is applied anywhere.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderAuthTemplates, subjectsToml, TEMPLATE_KINDS } from './render-auth-templates.mjs';

const seed = JSON.parse(readFileSync('scripts/fixtures/centre-identity-seed.json', 'utf8'));
const migration = readFileSync('supabase/migrations/147_centre_identity.sql', 'utf8');
assert.ok(migration.includes(`values ('${seed.name}', '${seed.short_name}', '${seed.tagline}',`), 'the fixture is the seed of migration 147');
assert.ok(migration.includes(`'${seed.city}', E'${seed.hours_text}'`), 'the fixture city is the seed city');

const { templates, subjects } = renderAuthTemplates(seed);
assert.deepEqual(Object.keys(templates).sort(), [...TEMPLATE_KINDS].sort());
assert.deepEqual(readdirSync('supabase/templates').sort(), TEMPLATE_KINDS.map(k => `${k}.html`).sort(), 'four templates exist');
for (const kind of TEMPLATE_KINDS) {
  const expected = readFileSync(`supabase/templates/${kind}.html`);
  assert.ok(Buffer.from(templates[kind], 'utf8').equals(expected), `${kind}.html byte for byte`);
}
const config = readFileSync('supabase/config.toml', 'utf8');
assert.ok(config.includes(subjectsToml(subjects)), 'the four [auth.email.template.*] blocks of config.toml, byte for byte');
console.log('PASS the seed renders supabase/templates and the config.toml subjects byte for byte');

// Another identity: nothing of English Hills, and values are escaped.
const other = { name: 'Centre <Atlas> & Co', short_name: 'Atlas "A"', city: 'Rabat' };
const rendered = renderAuthTemplates(other);
for (const kind of TEMPLATE_KINDS) {
  const text = rendered.templates[kind] + rendered.subjects[kind];
  assert.ok(!/english|hills|casablanca/i.test(text), `${kind}: no English Hills value`);
  assert.ok(!rendered.templates[kind].includes('<Atlas>'), `${kind}: the name is escaped`);
  assert.ok(rendered.templates[kind].includes('{{ .TokenHash }}'), `${kind}: the link is kept`);
}
assert.ok(rendered.templates.invite.includes('Centre &lt;Atlas&gt; &amp; Co vous invite'));
assert.ok(subjectsToml(rendered.subjects).includes('subject = "Votre invitation à l\'espace Atlas \\"A\\""'), 'subjects are TOML-quoted');
assert.throws(() => renderAuthTemplates({ name: 'X', short_name: '' }), /short_name/);
assert.throws(() => renderAuthTemplates({ name: 'X\nY', short_name: 'X' }), /control/);
console.log('PASS another identity leaves no English Hills value; values escaped; refusals');

// The command line writes files only into the given directory.
const dir = mkdtempSync(join(tmpdir(), 'auth-templates-'));
try {
  writeFileSync(join(dir, 'identity.json'), JSON.stringify(seed));
  execFileSync(process.execPath, ['scripts/render-auth-templates.mjs', '--identity', join(dir, 'identity.json'), '--out', join(dir, 'out')]);
  for (const kind of TEMPLATE_KINDS) assert.ok(readFileSync(join(dir, 'out', `${kind}.html`)).equals(readFileSync(`supabase/templates/${kind}.html`)));
  assert.equal(readFileSync(join(dir, 'out', 'subjects.toml'), 'utf8'), subjectsToml(subjects));
} finally { rmSync(dir, { recursive: true, force: true }); }
const source = readFileSync('scripts/render-auth-templates.mjs', 'utf8');
assert.ok(!/supabase\s+(db|functions|link|secrets)|fetch\(|api\.supabase|SUPABASE_ACCESS_TOKEN/i.test(source), 'the renderer applies nothing to any project');
console.log('PASS command line writes into --out only and applies nothing');
