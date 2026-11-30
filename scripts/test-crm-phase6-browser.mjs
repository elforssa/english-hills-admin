// Local Auth + real UI + RPC regression, « Inscrire et encaisser » (EAP, migration 127).
// Synthetic fixtures (receipts and charges included) are removed in finally.
// No Git mutations, production connections, external requests or real data copies.
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { assertLocalFeatureBranch } from './lib/assert-local-feature-branch.mjs';
import { assertLocalStack } from './lib/local-stack.mjs';
import { printSignInDiagnostics, recordSignInDiagnostics } from './lib/browser-signin-diagnostics.mjs';
assertLocalStack({ dbPort: '54322', apiUrl: 'http://127.0.0.1:54321' }); // follow-ups 142 (item 11): this checkout's stack only, before any statement
assertLocalFeatureBranch();
const env=Object.fromEntries(readFileSync('.env.local','utf8').split('\n').flatMap(line=>{const m=line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);return m?[[m[1],m[2].trim().replace(/^['"]|['"]$/g,'')]]:[];}));
const base='http://127.0.0.1:54321',app='http://localhost:3101';assert.equal(env.NEXT_PUBLIC_SUPABASE_URL,base);
const sql=s=>execFileSync('psql',['-X','-qAt','-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:s,encoding:'utf8',env:{...process.env,PGPASSWORD:'postgres'}}).trim();
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
const normalStudents=[],normalTests=[];
const run='phase6-'+randomUUID(),password=randomBytes(24).toString('base64url'),users=[];
let browser,actor;const pageErrors=[];
// M-A2 (137) revoked these wrappers for API roles: fixture-only calls to them run in a trusted
// session (same JWT claim, same rows); every other call still runs as authenticated.
const REVOKED=new Set(['add_note','record_call_outcome','record_whatsapp','record_conversation','record_conversation_decision','qualify_lead','schedule_task','complete_task','cancel_task','close_lost','close_not_qualified','reopen_lead',
  // 142 (deviation 3): crm_create_manual_lead has no API role; fixture creates run trusted.
  'create_manual_lead']);
const rpc=(name,data,id=actor,key=randomUUID())=>JSON.parse(sql(`begin;set local request.jwt.claim.sub=${quote(id)};${REVOKED.has(name)?'':'set local role authenticated;'}select public.crm_${name}(${quote(key)},${quote(JSON.stringify(data))}::jsonb);commit;`));
const detail=id=>JSON.parse(sql(`begin;set local request.jwt.claim.sub=${quote(actor)};select public.crm_get_workspace_detail('${id}');commit;`));
const act=(name,id,data={})=>rpc(name,{lead_id:id,expected_version:detail(id).version,...data});
// RWR-r5 §4.4: an agreed time must fall inside the centre hours. A Wednesday at 10:30 on the
// centre clock (UTC+0, public.centre_utc_offset) is inside every fixture policy.
const inHours=()=>{const d=new Date(Date.now()+3*86400000);while(d.getUTCDay()!==3)d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)+'T10:30:00Z';};
const next=(type='callback')=>({task_type:type,due_at:inHours()});
const intake=name=>rpc('create_manual_lead',{display_name:name,learner_name:'Enfant synthétique',phone:'0612345678',source_label:'Manuel · Téléphone'}).lead.id;
let page;
// Keep fixture dates future without depending on the machine's timezone.
const testDay=new Date(Date.now()+14*86400000);while(testDay.getUTCDay()!==2)testDay.setUTCDate(testDay.getUTCDate()+1);
const future=testDay.toISOString().slice(0,10)+'T13:00';
const dialog=()=>page.getByRole('dialog').last();
async function screenshot(options){await page.evaluate(async()=>{document.querySelectorAll('[role=dialog]').forEach(el=>{el.scrollTop=0;});await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));});await page.screenshot(options);}
async function save(){await dialog().getByRole('button',{name:'Enregistrer',exact:true}).click();await dialog().getByText(/Action enregistrée\.|Nouveau prospect créé\./).waitFor();}
async function done(){await dialog().getByRole('button',{name:'Terminé',exact:true}).click();}
async function open(id){await page.goto(`${app}/crm/leads?lead=${id}`);await page.getByRole('dialog').getByText('Historique',{exact:true}).waitFor();}
// RCC-B1 E2: an Autres actions item opens its dialog after the menu returns focus to its trigger.
async function more(label){await page.getByRole('button',{name:'Autres actions',exact:true}).click();await page.getByRole('menuitem',{name:label,exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('[role=dialog]').length>1);}
async function fillTask(){const preset=dialog().getByLabel('Échéance du rappel',{exact:true});if(await preset.count())await preset.selectOption('exact');await dialog().getByLabel('Date et heure · Casablanca',{exact:true}).fill(future);}
async function login(user){await page.goto(app+'/login');await page.waitForFunction(()=>Object.keys(document.querySelector('#email')||{}).some(k=>k.startsWith('__reactProps')));await page.waitForTimeout(500);await page.getByLabel('Adresse email',{exact:true}).fill(user.email);await page.getByLabel('Mot de passe',{exact:true}).fill(password);await page.getByRole('button',{name:'Se connecter',exact:true}).click();await page.waitForURL(url=>!url.pathname.startsWith('/login'));}
try {
 assert.equal(sql('select count(*) from public.crm_followup_policies'),'0','clean policy baseline required');
 for(const role of ['director','receptionist','admin']){
  const email=`${run}-${role}@example.invalid`;
  const response=await fetch(base+'/auth/v1/admin/users',{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password,email_confirm:true,user_metadata:{role:'director'}})});
  assert.equal(response.status,200);const user=await response.json();users.push({id:user.id,email,role});sql(`update public.profiles set role=${quote(role)},full_name=${quote('Accueil synthétique '+role)} where id='${user.id}'`);
 }
 actor=users[1].id;
 browser=recordSignInDiagnostics(await chromium.launch({headless:true}));const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(60000);await login(users[1]);
 const hours=Object.fromEntries([2,3,4,5,6].map(i=>[i,[['10:00','12:30'],['15:20','20:00']]]));hours[1]=[['15:00','20:00']];hours[7]=[];rpc('create_followup_policy',{weekly_hours:hours,attempt_offsets:[0,0,1,3,5]},users[0].id);
 const makeLead=(contact,learner)=>{const id=rpc('create_manual_lead',{display_name:contact,learner_name:learner,phone:'0612345678',source_label:'Manuel · Téléphone'}).lead.id;act('qualify_lead',id,{conversation_channel:'phone',note:'Le parent souhaite une inscription',qualification_step:'enrollment',next_task:next('enrollment_followup')});return id;};
 // RWR-r5 §4.2: a test is booked on the test path (an enrolment action refuses a booking
 // until it is changed), then its result prefills the enrolment.
 const lead=rpc('create_manual_lead',{display_name:'Sara inscription CRM',learner_name:'Adam inscription CRM',phone:'0612345678',source_label:'Manuel · Téléphone'}).lead.id;
 act('qualify_lead',lead,{conversation_channel:'phone',note:'Le parent souhaite un test puis une inscription',qualification_step:'placement_test',next_task:next('confirm_placement_test')});
 const confirm=detail(lead).open_tasks.find(t=>t.task_type==='confirm_placement_test');
 const placement=rpc('book_placement_test',{lead_id:lead,expected_version:detail(lead).version,task_id:confirm.id,expected_task_version:confirm.version,date_test:inHours().slice(0,10),heure:'10:30'}).placement.id;
 // RWR-r5 C2 (141): staff no longer write the table, and a result waits for the start time, so the
 // setup moves the test to yesterday (replica role) and records the result in a trusted session
 // carrying the receptionist's claim (the CRM milestone names the actor).
 sql(`begin;set local session_replication_role=replica;update public.placement_tests set date_test=(now() at time zone public.centre_utc_offset())::date-1 where id='${placement}';set local session_replication_role=origin;
  set local request.jwt.claim.sub='${actor}';update public.placement_tests set status='Résultat saisi',niveau_recommande='Child 2' where id='${placement}';commit;`);
 const counts=()=>JSON.parse(sql('select jsonb_build_array((select count(*) from public.students),(select count(*) from public.enrollments),(select count(*) from public.charges),(select count(*) from public.receipts),(select count(*) from public.financial_events),(select count(*) from auth.users),(select count(*) from public.profiles))'));
 const before=counts();await open(lead);await page.getByRole('button',{name:'Inscrire et encaisser',exact:true}).waitFor();await screenshot({path:join(tmpdir(), 'hills-phase6-before.png'),fullPage:false});
 await page.getByRole('button',{name:'Inscrire et encaisser',exact:true}).click();await dialog().getByLabel('Nom de l’apprenant',{exact:true}).waitFor();assert.deepEqual(counts(),before,'opening dialog creates nothing');assert.equal(await dialog().getByLabel('Nom de l’apprenant',{exact:true}).inputValue(),'Adam inscription CRM');await screenshot({path:join(tmpdir(), 'hills-phase6-dialog.png'),fullPage:false});
 await dialog().getByRole('button',{name:'Créer un nouvel apprenant',exact:true}).click();
 // RWR-r5 C1 (§6.1): no matching learner → straight to step 2; otherwise confirm the review, then « Continuer ».
 const decision=dialog().getByLabel('J’ai vérifié les correspondances : il s’agit d’un autre apprenant.',{exact:true});await dialog().getByText('2 / 3 · Inscription').or(decision).first().waitFor();
 if(await decision.count()){await decision.check();await dialog().getByRole('button',{name:'Continuer',exact:true}).click();}
 await expect(dialog().getByLabel('Niveau proposé',{exact:true})).toHaveValue('Child 2');assert.equal(await dialog().getByLabel('Démarrage',{exact:true}).count(),0,'no initial status choice');await dialog().getByLabel('Année scolaire',{exact:true}).fill('2026/2027');await dialog().getByRole('button',{name:'Continuer',exact:true}).click();await dialog().getByText('3 / 3 · Paiement').waitFor();assert.deepEqual(counts(),before,'payment step creates nothing');
 await dialog().getByLabel('Prix brut convenu',{exact:true}).fill('3000');await dialog().getByLabel('Montant payé aujourd’hui',{exact:true}).fill('1000');
 const requests=[];let drop=true;await page.route('**/rest/v1/rpc/crm_enroll_and_collect',async route=>{requests.push(route.request().postDataJSON());if(drop){drop=false;await route.fetch();await route.abort('failed');}else await route.continue();});
 await dialog().getByRole('button',{name:'Inscrire et encaisser',exact:true}).click();await dialog().getByRole('alert').filter({hasText:'Impossible de confirmer'}).waitFor();await dialog().getByRole('button',{name:'Inscrire et encaisser',exact:true}).dblclick();await dialog().getByRole('button',{name:'Terminé',exact:true}).waitFor();assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);await page.unroute('**/rest/v1/rpc/crm_enroll_and_collect');await done();
 // EAP (migration 127): one learner, one Confirmed enrollment, one charge and one receipt; no Auth write; converted at once.
 const after=counts();assert.deepEqual(after.slice(0,4),[before[0]+1,before[1]+1,before[2]+1,before[3]+1]);assert.deepEqual(after.slice(5),before.slice(5),'no auth or profile write');
 const linked=detail(lead);assert.equal(linked.status,'CONVERTED');assert.equal(linked.enrollment.status,'Confirmed');assert.equal(sql(`select count(*) from public.crm_tasks where lead_id='${lead}' and task_type='enrollment_followup' and status='open'`),'0','the conversion closes the follow-up');
 assert.equal(sql(`select count(*) from public.receipts where student_id='${linked.enrollment.student_id}'`),'1');await screenshot({path:join(tmpdir(), 'hills-phase6-enrolled.png'),fullPage:false});
 assert.equal(sql(`select student_id is null from public.placement_tests where id='${placement}'`),'t');console.log('PASS explicit enrollment, result prefill, no creation on opening/review, lost-response replay, one receipt, no auth writes, paid enrollment converts at once');
 await open(lead);await page.getByRole('dialog').getByText('Inscription confirmée',{exact:true}).first().waitFor();assert.equal(await page.getByTestId('next-action-panel').count(),0,'no next action on a converted prospect');assert.equal(await page.getByRole('button',{name:'Inscrire et encaisser',exact:true}).count(),0);await page.getByRole('link',{name:"Ouvrir l'apprenant",exact:true}).waitFor();await screenshot({path:join(tmpdir(), 'hills-phase6-converted-drawer.png'),fullPage:false});
 await page.getByRole('link',{name:"Ouvrir l'apprenant",exact:true}).click();await page.waitForURL(url=>url.pathname==='/students/'+linked.enrollment.student_id);await page.getByRole('heading',{name:'Adam inscription CRM',exact:true}).waitFor();
 await page.goto(app+'/crm/today');await page.getByRole('heading',{name:'Tâches · Mon travail',exact:true}).waitFor();await page.getByText('Aucun prospect dans cette échéance et ce périmètre. Choisissez une autre échéance ou un autre onglet.',{exact:true}).waitFor();await expect(page.getByTestId('work-row')).toHaveCount(0);
 await page.goto(app+'/crm/leads?layout=list');await page.getByRole('button',{name:/^Filtres/}).click();await page.getByLabel('Statut',{exact:true}).selectOption('CONVERTED');await page.getByTestId('opportunity-row').filter({hasText:'Sara inscription CRM'}).waitFor();await screenshot({path:join(tmpdir(), 'hills-phase6-converted.png'),fullPage:false});
 await page.setViewportSize({width:390,height:844});await open(lead);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await screenshot({path:join(tmpdir(), 'hills-phase6-mobile.png'),fullPage:false});await page.setViewportSize({width:1440,height:1000});
 console.log('PASS paid conversion, converted search, sales actions/queue removed, safe student navigation and mobile');
 // Family candidates share a telephone; explicit selection is mandatory. The existing
 // enrollment was paid at the desk (receipt form command), so it is linked without a payment (Q12).
 const existing=randomUUID(),sibling=randomUUID();normalStudents.push(existing,sibling);
 sql(`insert into public.students(id,full_name,date_naissance,telephone,status,session_type) values('${existing}','Adam déjà inscrit','2014-05-10','0612345678','Prospect','Yearly'),('${sibling}','Lina même famille','2016-06-11','0612345678','Prospect','Yearly');`);
 sql(`begin;set local request.jwt.claim.sub='${actor}';set local role authenticated;select public.create_charge_payment(${quote(JSON.stringify({student_id:existing,session_type:'Yearly',school_year:'2026/2027',level:'Child 2',gross_amount:3000,discount_amount:0,payment_amount:1000,payment_method:'Espèces',idempotency_key:randomUUID()}))}::jsonb);commit;`);
 const enrollment=sql(`select id from public.enrollments where student_id='${existing}'`);
 const second=makeLead('Parent inscription existante','Adam déjà inscrit');await open(second);await page.getByRole('button',{name:'Inscrire et encaisser',exact:true}).click();await dialog().getByRole('button',{name:'Utiliser cet apprenant',exact:true}).first().waitFor();assert.ok(await dialog().getByRole('button',{name:'Continuer',exact:true}).isDisabled());await dialog().getByText('Lina même famille',{exact:true}).waitFor();await screenshot({path:join(tmpdir(), 'hills-phase6-candidate.png'),fullPage:false});
 await dialog().getByText('Adam déjà inscrit',{exact:true}).locator('..').getByRole('button',{name:'Utiliser cet apprenant',exact:true}).click();await dialog().getByRole('button',{name:'Continuer',exact:true}).click();await dialog().getByRole('button',{name:'Rattacher cette inscription payée',exact:true}).click();await dialog().getByRole('button',{name:'Continuer',exact:true}).click();await dialog().getByText('3 / 3 · Vérification').waitFor();const existingCounts=counts();await dialog().getByRole('button',{name:'Rattacher cette inscription payée',exact:true}).click();await dialog().getByText('Inscription payée rattachée',{exact:true}).waitFor();assert.deepEqual(counts(),existingCounts,'no learner, enrollment, charge or receipt created');assert.equal(detail(second).status,'CONVERTED');assert.equal(detail(second).enrollment.id,enrollment);await done();
 assert.equal(sql(`select count(*) from public.crm_activities where lead_id='${second}' and event_type='lead_converted'`),'1');console.log('PASS ambiguous sibling candidates require choice; existing paid enrollment links atomically without duplicates or a second receipt');
 // A historical downgrade (the journalled-revert flags write a retired status) keeps the
 // conversion; the review indication is visible to a director.
 sql(`begin;set local request.jwt.claim.sub='${users[2].id}';set local eh.membership_sync=on;set local eh.enrollment_command=on;update public.enrollments set status='Rejected' where id='${enrollment}';commit;`);await open(second);assert.equal(detail(second).status,'CONVERTED');assert.equal(await page.getByText(/Direction : cette conversion/).count(),0);
 await context.close();const directorContext=await browser.newContext({viewport:{width:1440,height:1000}});await directorContext.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());page=await directorContext.newPage();page.on('pageerror',e=>pageErrors.push(e.message));await login(users[0]);await open(second);await page.getByText(/Direction : cette conversion nécessite une vérification/).waitFor();assert.deepEqual(pageErrors,[]);
 await page.goto(`${app}/receipts/new?student_id=${linked.enrollment.student_id}`);
 await page.getByText('Apprenant sélectionné',{exact:true}).waitFor();
 // RWR-r5 C1 (§6.1): « Encaisser » opens on the oldest open balance (the CRM enrollment's own charge);
 // « Nouvelle inscription » leads to the new-charge path checked below.
 await page.locator('[data-balance-id] button[aria-pressed=true]').waitFor();
 await page.getByRole('button',{name:'Nouvelle inscription',exact:true}).click();
 await page.getByText('Session *',{exact:true}).locator('..').locator('select').selectOption('Yearly');
 await page.getByText('Année scolaire *',{exact:true}).locator('..').locator('select').selectOption('2026/2027');
 const receiptChoice=page.getByText('Inscription à rattacher',{exact:true}).locator('..').locator('select');await receiptChoice.waitFor();
 await expect(receiptChoice.locator(`option[value="${linked.enrollment.id}"]`)).toContainText('Inscription CRM');
 await expect(receiptChoice.locator('option[value="new"]')).toHaveJSProperty('disabled',true);
 await page.getByText(/Une inscription CRM existe pour ce programme et cette année/).waitFor();
 await receiptChoice.selectOption(linked.enrollment.id);await expect(receiptChoice).toHaveValue(linked.enrollment.id);
 await page.screenshot({path:join(tmpdir(), 'hills-phase6-receipt-selection.png'),fullPage:true});
 console.log('PASS receipt CRM marker, disabled implicit duplicate and explicit enrollment selection');
 assert.deepEqual(pageErrors,[]);await directorContext.close();
 console.log('PASS downgrade preserves conversion and director-visible review indication; no browser errors');
} catch(error) {
 await printSignInDiagnostics();
 console.error(error.message);
 if(page&&!page.isClosed()){console.error((await page.locator('body').innerText()).slice(-4500));await screenshot({path:join(tmpdir(), 'hills-phase6-failure.png'),fullPage:true});}throw error;
} finally {
 if(browser)await browser.close();
 if(users.length){const ids=users.map(u=>quote(u.id)).join(',');const linkedStudents=JSON.parse(sql(`select coalesce(json_agg(student_id) filter(where student_id is not null),'[]') from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids}))`));const studentIds=[...new Set([...normalStudents,...linkedStudents])].map(quote).join(',')||'null';sql(`begin;
 lock table public.placement_tests,public.crm_activities,public.crm_command_requests,public.crm_contacts,public.crm_followup_policies,public.crm_leads,public.crm_submission_attribution,public.crm_submissions,public.crm_tasks,public.crm_revenue_entries in access exclusive mode;
 alter table public.placement_tests disable trigger crm_placement_integrity;alter table public.crm_activities disable trigger crm_activities_immutable;alter table public.crm_submissions disable trigger crm_submission_immutable;alter table public.crm_command_requests disable trigger crm_requests_immutable;alter table public.crm_followup_policies disable trigger crm_policy_immutable;
 -- EAP (127): every CRM enrollment now collects a payment, so its lead has revenue entries.
 alter table public.crm_revenue_entries disable trigger crm_revenue_immutable;delete from public.crm_revenue_entries where lead_id in(select id from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids})));alter table public.crm_revenue_entries enable trigger crm_revenue_immutable;
 with removed_placements as(delete from public.placement_tests where crm_lead_id in(select id from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids}))) returning id),removed_tasks as(delete from public.crm_tasks where lead_id in(select id from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids}))) returning id),removed_activities as(delete from public.crm_activities where lead_id in(select id from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids}))) returning id),removed_submissions as(delete from public.crm_submissions where resolved_by in(${ids}) returning id),removed_leads as(delete from public.crm_leads where contact_id in(select id from public.crm_contacts where created_by in(${ids})) returning id) select count(*) from removed_leads;
 delete from public.crm_contacts where created_by in(${ids});delete from public.crm_command_requests where actor_scope in(${ids});delete from public.crm_followup_policies where created_by in(${ids});
 set constraints all immediate;alter table public.placement_tests enable trigger crm_placement_integrity;alter table public.crm_activities enable trigger crm_activities_immutable;alter table public.crm_submissions enable trigger crm_submission_immutable;alter table public.crm_command_requests enable trigger crm_requests_immutable;alter table public.crm_followup_policies enable trigger crm_policy_immutable;
 set local english_hills.receipt_test_cleanup = 'on';delete from public.financial_events where actor_id in(${ids});delete from public.financial_requests where actor_id in(${ids});delete from public.receipts where student_id in(${studentIds});delete from public.charge_discount_reasons where charge_id in(select id from public.charges where student_id in(${studentIds}));delete from public.charges where student_id in(${studentIds});
 set local eh.enrollment_command = on; set local eh.membership_sync = on; delete from public.enrollments where student_id in(${studentIds});delete from public.students where id in(${studentIds});alter table public.profiles disable trigger role_security_guard;delete from auth.users where id in(${ids});update role_security.director_guard set director_count=(select count(*) from profiles where role='director');alter table public.profiles enable trigger role_security_guard;delete from public.activity_log where actor_id in(${ids}) or target_id in(${ids});delete from public.rate_limits where user_id in(${ids});commit;`);}
 console.log('PASS synthetic browser fixtures removed; history guards restored');
}
