// Portal readiness (plan PRF-r2) browser check, local stack only. Requires the built
// app on 127.0.0.1:3101 (npm run build && npm run start). Seeds a linked teacher, a
// linked parent, a self-linked adult learner and the office login, then checks in
// Chromium: the teacher portal, group list and page (no phone column), attendance,
// assessments and portfolios render from the class list, with no delete for a
// teacher; the learning-style and leave tabs and page are gone (plan UFR-r1 Release A); the parent and student portals render
// from the projections; every message composer lists names, never an address; no
// Supabase response received by the teacher's or the parent's browser carries
// another person's address or phone; a Notifications send that fails part-way is
// locked and its retry sends nothing twice. Removes only this run's fixtures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID, randomBytes } from 'node:crypto';
import { chromium } from '@playwright/test';
import { assertLocalFeatureBranch } from './lib/assert-local-feature-branch.mjs';
import { formatPhoneFr } from '../src/lib/phone.mjs';
import { assertLocalStack } from './lib/local-stack.mjs';
assertLocalStack({ apiUrl: 'http://127.0.0.1:54321', container: 'supabase_db_hills-admin-next' }); // follow-ups 142 (item 11): this checkout's stack only, before any statement

assertLocalFeatureBranch(new URL('../', import.meta.url));
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
}));
const base = 'http://127.0.0.1:54321', container = 'supabase_db_hills-admin-next', app = 'http://localhost:3101';
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, base, 'local Supabase only');
setTimeout(() => { console.error('FAIL portal browser check stalled'); process.exit(1); }, 8 * 60_000).unref();
const sql = input => execFileSync('docker', ['exec', '-i', container, 'psql', '-X', '-qAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', timeout: 120_000 }).trim();
const run = 'portal-ui-' + randomUUID().slice(0, 8), password = randomBytes(18).toString('base64url');
const ids = Object.fromEntries(['teacher', 'group', 'otherGroup', 'child', 'other', 'adult'].map(k => [k, randomUUID()]));
const users = {};
// Invented digits only: since migration 139 (RWR-r5 B1) a student phone must be a valid number,
// stored in E.164, so the leak checks look for both forms.
const digits = String(randomInt(100000, 1000000));
const phones = { child: '0655' + digits, other: '0666' + digits, adult: '0677' + digits };
const storedPhones = Object.values(phones).map(p => '+212' + p.slice(1));
let browser;

async function createUser(key, role) {
  const email = `${run}-${key}@example.invalid`;
  const response = await fetch(base + '/auth/v1/admin/users', { method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }) });
  assert.equal(response.status, 200, 'local Auth user');
  const id = (await response.json()).id;
  sql(`update public.profiles set role='${role}', full_name='${run} ${key}' where id='${id}'`);
  users[key] = { id, email };
}
async function signIn(key, home) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Only the local app and the local stack; everything else is refused.
  await context.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  const bodies = [], requests = [];
  page.on('request', request => { if (request.url().startsWith(base)) requests.push(request.url()); });
  page.on('response', async response => {
    if (!response.url().startsWith(base)) return;
    try { bodies.push(await response.text()); } catch { /* navigation discarded the body */ }
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(app + '/login'); await page.waitForLoadState('networkidle');
    await page.getByLabel('Adresse email', { exact: true }).fill(users[key].email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    try { await page.waitForURL(app + home, { timeout: 15000 }); return { page, bodies, requests, context }; } catch { /* cold build */ }
  }
  throw new Error('Login failed for ' + key);
}
// Every address or phone of the fixtures except the viewer's own login.
function assertNoContacts(bodies, viewer) {
  const values = [...Object.values(phones), ...storedPhones, ...Object.values(users).map(u => u.email).filter(e => e !== users[viewer].email)];
  for (const body of bodies) for (const value of values) assert.ok(!body.includes(value), `${viewer} received a contact value`);
}
async function composerOptions(page) {
  await page.getByRole('button', { name: /Nouveau message/ }).click();
  // The recipient list loads asynchronously; every caller expects at least one recipient.
  await page.locator('select#portal-message-to option').first().waitFor({ state: 'attached' });
  const options = await page.locator('#portal-message-to option').allTextContents();
  await page.getByRole('button', { name: 'Fermer' }).click();
  return options;
}

try {
  for (const [key, role] of [['teacher', 'teacher'], ['parent', 'parent'], ['student', 'student'], ['office', 'admin']]) await createUser(key, role);
  sql(`begin;
    insert into public.app_config(key, value, label) values ('portal_office_profile_id', '${users.office.id}', 'Accueil portail ${run}');
    insert into public.teachers(id, full_name, email, contract_type) values ('${ids.teacher}', 'Prof ${run}', '${users.teacher.email}', 'Freelance');
    update public.profiles set linked_teacher_id = '${ids.teacher}' where id = '${users.teacher.id}';
    insert into public.groups(id, name, session_type, niveau, teacher_id, annee, jours, horaire, salle)
      values ('${ids.group}', 'Groupe ${run}', 'Yearly', 'Child 1', '${ids.teacher}', '2026-2027', 'Lundi', '17:00', 'S1');
    insert into public.students(id, full_name, email, parent_email, telephone, status, age_category, session_type, notes) values
      ('${ids.child}', 'Sara ${run}', null, '${users.parent.email}', '${phones.child}', 'Prospect', 'Young Learners (6-12)', 'Yearly', 'note interne'),
      ('${ids.other}', 'Lina ${run}', null, '${run}-other@example.invalid', '${phones.other}', 'Prospect', 'Young Learners (6-12)', 'Yearly', null),
      ('${ids.adult}', 'Karim ${run}', '${users.student.email}', null, '${phones.adult}', 'Prospect', 'Adults (18+)', 'Yearly', null);
    insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
      ('${ids.child}', '${ids.group}', 'Validated', 'Yearly', '2026/2027', 'Child 1'),
      ('${ids.other}', '${ids.group}', 'Validated', 'Yearly', '2026/2027', 'Child 1'),
      ('${ids.adult}', '${ids.group}', 'Validated', 'Yearly', '2026/2027', 'Child 1');
    -- Another teacher's group (not listed for this teacher) and academic rows to list.
    insert into public.groups(id, name, session_type, niveau, annee) values ('${ids.otherGroup}', 'Groupe ${run} autre', 'Yearly', 'Child 1', '2026-2027');
    insert into public.portfolios(student_id, student_name, title, project_type) values ('${ids.child}', 'Sara ${run}', 'T1 portfolio ${run}', 'Other');
    insert into public.learning_assessments(student_id, student_name, date_assessment, kolb_style) values ('${ids.child}', 'Sara ${run}', current_date, 'Diverging');
    insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at) values
      ('${ids.child}', 'parent', '${users.parent.id}', '${users.parent.email}', 'active', now()),
      ('${ids.adult}', 'self', '${users.student.id}', '${users.student.email}', 'active', now());
    commit;`);
  browser = await chromium.launch({ headless: true });

  // Teacher: portal, group page, attendance and assessments from the class list.
  const teacher = await signIn('teacher', '/teacher-portal');
  await teacher.page.getByText('Groupe ' + run).first().waitFor();
  await teacher.page.getByText('3 apprenants').waitFor();
  await teacher.page.getByRole('button', { name: 'Messages' }).click();
  const teacherOptions = await composerOptions(teacher.page);
  assert.deepEqual(teacherOptions.sort(), ['Accueil English Hills', `Karim ${run}`, `Parent de Sara ${run}`].sort());
  assert.ok(teacherOptions.every(o => !o.includes('@')));
  await teacher.page.goto(app + '/groups/' + ids.group);
  await teacher.page.getByText('Lina ' + run).waitFor();
  assert.equal(await teacher.page.getByRole('columnheader', { name: 'Téléphone' }).count(), 0, 'no phone column for a teacher');
  assert.equal(await teacher.page.getByText(phones.child).count(), 0);
  assert.equal(await teacher.page.getByText('+212' + phones.child.slice(1)).count(), 0);
  // Since 139 a phone is displayed « 06 55 … » (review of #217): no form of it, the display one included.
  assert.equal(await teacher.page.getByText(formatPhoneFr(phones.child)).count(), 0);
  const teacherGroupText = await teacher.page.locator('body').innerText();
  for (const form of [phones.child, '+212' + phones.child.slice(1), formatPhoneFr(phones.child), phones.child.slice(1)]) {
    assert.ok(!teacherGroupText.includes(form), `teacher group page shows no phone (${form.slice(0, 4)}…)`);
  }
  await teacher.page.goto(app + '/attendance');
  await teacher.page.locator('select').first().selectOption(ids.group);
  await teacher.page.getByText('Sara ' + run).waitFor();
  await teacher.page.goto(app + '/assessments');
  await teacher.page.getByRole('heading').first().waitFor();
  // Group list: only the teacher's group, counted from the class list; no management action.
  await teacher.page.goto(app + '/groups');
  await teacher.page.getByRole('link', { name: 'Groupe ' + run }).first().waitFor();
  assert.equal(await teacher.page.getByRole('link', { name: 'Groupe ' + run + ' autre' }).count(), 0, 'another teacher\'s group is not listed');
  assert.equal(await teacher.page.getByRole('button', { name: /Nouveau groupe/ }).count(), 0);
  // Portfolios: the class list feeds the forms; no delete for a teacher (Q2 = A).
  await teacher.page.goto(app + '/portfolios');
  await teacher.page.getByRole('heading', { level: 1 }).waitFor();
  await teacher.page.getByText('T1 portfolio ' + run).waitFor();
  assert.equal(await teacher.page.getByRole('button', { name: /^Supprimer le projet/ }).count(), 0, 'no portfolio delete for a teacher');
  // Plan UFR-r1 Release A: even with a learning-style row on file, the removed page sends
  // the teacher to the portal, and the portal has no learning-style or leave tab.
  await teacher.page.goto(app + '/learning-assessments');
  await teacher.page.waitForURL(app + '/teacher-portal');
  await teacher.page.getByRole('button', { name: 'Mes groupes' }).waitFor();
  assert.equal(await teacher.page.getByRole('button', { name: /apprentissage|^Congés$/ }).count(), 0, 'no learning-style or leave tab');
  await teacher.page.waitForLoadState('networkidle');
  assert.deepEqual(teacher.requests.filter(u => /\/rest\/v1\/(?:learning_assessments|leave_requests)\b/.test(u)), [], 'no read of a removed table');
  assertNoContacts(teacher.bodies, 'teacher');
  await teacher.context.close();
  console.log('PASS teacher portal, group list and page (no phone column), attendance, assessments and portfolios from the class list; no delete; names-only composer; no learning-style or leave screen');

  // Parent: linked child, payments tab, names-only composer.
  const parent = await signIn('parent', '/parent-portal');
  await parent.page.getByText('Sara ' + run).first().waitFor();
  assert.equal(await parent.page.getByText('Lina ' + run).count(), 0, 'another family\'s learner is never listed');
  // Enrollment at payment D4 (Q8): no re-enrollment request; the family writes to the office instead.
  await parent.page.getByText('Pour une réinscription, contactez l’accueil').waitFor();
  assert.equal(await parent.page.getByRole('button', { name: /Demander une réinscription/ }).count(), 0, 'no re-enrollment request button');
  await parent.page.getByRole('button', { name: 'Écrire à l’accueil' }).click();
  await parent.page.getByRole('tab', { name: /^Messages/, selected: true }).waitFor();
  await parent.page.getByRole('tab', { name: /^Paiements/ }).click();
  await parent.page.getByText('Aucun paiement enregistré.').waitFor();
  await parent.page.getByRole('tab', { name: /^Messages/ }).click();
  const parentOptions = await composerOptions(parent.page);
  assert.deepEqual(parentOptions.sort(), ['Accueil English Hills', `Prof ${run} — enseignant`].sort());
  await parent.page.waitForLoadState('networkidle');
  assert.equal(await parent.page.getByRole('tab', { name: /apprentissage/ }).count(), 0, 'no learning-style tab (UFR-r1)');
  assert.deepEqual(parent.requests.filter(u => /\/rest\/v1\/learning_assessments\b/.test(u)), [], 'no read of a removed table');
  assertNoContacts(parent.bodies, 'parent');
  await parent.context.close();
  console.log('PASS parent portal from the projections: linked child only, re-enrollment through the office, payments, names-only composer, no contact value received');

  // Student: own record through the self link.
  const student = await signIn('student', '/student-portal');
  await student.page.getByText('Karim ' + run).first().waitFor();
  await student.page.waitForLoadState('networkidle');
  assert.equal(await student.page.getByText(/apprentissage/).count(), 0, 'no learning-style tab (UFR-r1)');
  assert.deepEqual(student.requests.filter(u => /\/rest\/v1\/learning_assessments\b/.test(u)), [], 'no read of a removed table');
  assertNoContacts(student.bodies, 'student');
  await student.context.close();
  console.log('PASS student portal from the self link');

  // Notifications (re-review): a part-way failure locks the form to that notice; the
  // retry finishes it without a second e-mail or row, and the learner cannot be re-picked.
  const office = await signIn('office', '/dashboard');
  const emailPosts = []; let failRow = true, emailDelay = 0;
  await office.context.route(app + '/api/email/send', async route => {
    emailPosts.push(route.request().postDataJSON());
    await new Promise(resolve => setTimeout(resolve, emailDelay));
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
  });
  await office.context.route(base + '/rest/v1/notifications*', async route => {
    if (route.request().method() === 'POST' && failRow) {
      failRow = false;
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"simulated failure"}' });
    }
    return route.continue();
  });
  await office.page.goto(app + '/notifications');
  await office.page.getByRole('button', { name: 'Envoyer une notification' }).click();
  const dialog = office.page.getByRole('dialog');
  await dialog.locator('select').nth(1).selectOption(ids.child);
  await dialog.getByText(users.parent.email).waitFor();
  await dialog.locator('input').first().fill('Notice ' + run);
  await dialog.locator('textarea').fill('Bonjour');
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await dialog.getByRole('button', { name: 'Réessayer' }).waitFor();
  assert.ok(await dialog.locator('select').nth(1).isDisabled(), 'the learner cannot be re-picked after a part-way failure');
  assert.ok(await dialog.locator('input').first().isDisabled(), 'the notice is locked');
  assert.equal(emailPosts.length, 1);
  await dialog.getByRole('button', { name: 'Réessayer' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal(emailPosts.length, 1, 'the retry sends no second e-mail');
  assert.equal(sql(`select count(*) || ':' || bool_and(recipient_profile_id = '${users.parent.id}') from public.notifications
    where subject = 'Notice ${run}'`), '1:true', 'one row, for the linked account');
  console.log('PASS notifications: a part-way failure locks the notice; the retry sends no second e-mail and saves one row');
  // Communications: the "Envoi interrompu" notice never shows during a normal (slow) send.
  emailDelay = 1500;
  await office.page.goto(app + '/communications');
  await office.page.getByRole('button', { name: 'Message', exact: true }).click();
  const composer = office.page.getByRole('dialog');
  await composer.locator('select').nth(1).selectOption(ids.child);
  await composer.getByText(users.parent.email).waitFor();
  await composer.locator('input').first().fill('Message ' + run);
  await composer.locator('textarea').fill('Bonjour');
  await composer.getByRole('button', { name: 'Envoyer' }).click();
  let interruptedShown = false;
  while (await composer.count()) {
    if (await office.page.getByText(/Envoi interrompu/).count()) interruptedShown = true;
    await office.page.waitForTimeout(100);
  }
  assert.equal(interruptedShown, false, 'no interruption notice during a normal send');
  assert.equal(sql(`select count(*) from public.messages where subject = 'Message ${run}'`), '1');
  await office.context.close();
  console.log('PASS communications: no interruption notice during a normal send');
  console.log('PASS portal readiness browser check');
} finally {
  if (browser) await browser.close();
  const userIds = Object.values(users).map(u => `'${u.id}'`).join(',') || 'null';
  sql(`begin;
    delete from public.messages where sender_profile_id in (${userIds}) or recipient_profile_id in (${userIds});
    delete from public.notifications where subject = 'Notice ${run}';
    delete from public.family_links where student_id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    set local eh.enrollment_command = on;
    delete from public.attendance where student_id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    delete from public.portfolios where student_id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    delete from public.learning_assessments where student_id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    delete from public.enrollments where student_id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    delete from public.students where id in ('${ids.child}', '${ids.other}', '${ids.adult}');
    delete from public.groups where id in ('${ids.group}', '${ids.otherGroup}');
    update public.profiles set linked_teacher_id = null where linked_teacher_id = '${ids.teacher}';
    delete from public.teachers where id = '${ids.teacher}';
    delete from public.app_config where key = 'portal_office_profile_id' and label = 'Accueil portail ${run}';
    delete from public.activity_log where actor_id in (${userIds}) or target_id in ('${ids.child}', '${ids.other}', '${ids.adult}', '${ids.group}', '${ids.teacher}');
    alter table public.profiles disable trigger role_security_guard;
    delete from auth.users where id in (${userIds});
    alter table public.profiles enable trigger role_security_guard;
    update role_security.director_guard set director_count = (select count(*) from public.profiles where role = 'director');
    commit;`);
  console.log('Synthetic portal UI fixtures removed.');
}
