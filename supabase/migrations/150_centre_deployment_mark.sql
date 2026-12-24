-- The mark in each database, and the rule « every receipt has a number » (plan NCS-r3,
-- docs/architecture/plans/new-centre-scripts.md, ADR-025; approved for architecture by the owner
-- on 2026-12-23 with D1–D15 = A; D5 and D12). Migration 150, after 149.
--
-- It creates:
--  * in the existing schema centre_security (migration 147; no API privilege on it):
--    table centre_security.deployment — one row (id is always true): centre_key (empty until set,
--    then fixed for ever: a lower-case letter then 1 to 15 lower-case letters or digits), state
--    ('live' or 'setup'), sheet_sha256, steps (one object per completed set-up step: name, at,
--    commit), opened_at, sealed_at. Row-level security on, no policy, every privilege revoked from
--    public, anon, authenticated and service_role. The application does not read it.
--    Starting row: 'live' with no key. A database is « in use » unless it was explicitly opened
--    for set-up.
--  * centre_security.step_ok(jsonb) — the form of one step record.
--  * centre_security.guard_deployment() and two triggers on the table, declared ENABLE ALWAYS so
--    that they also fire in a session with session_replication_role = replica. Every update must
--    be one of these four, anything else is refused (55000):
--      1. enrol:    'live' without key → 'live' with a key, nothing else changed;
--      2. open:     'live' without key → 'setup' with a key and the sheet's fingerprint, no step,
--                   only while the database is empty (no row in auth.users, profiles, students,
--                   groups, enrollments, charges, receipts, and every receipt counter at 0 or 1);
--                   the guard counts itself and stamps opened_at;
--      3. progress: 'setup' → 'setup', exactly one step record appended, nothing else changed;
--      4. seal:     'setup' → 'live', optionally appending the last step record in the same
--                   update (review note 6), nothing else changed; the guard stamps sealed_at.
--    Every delete and every truncate is refused. An insert is not guarded: the fixed id allows one
--    row and its deletion is refused, so the only insert that can succeed is the one that loads
--    the row into an empty copy (a restore). The guard has no setting that switches it off; it
--    protects against a script pointed at the wrong database, not against the table's owner
--    disabling it on purpose.
--  * constraint receipts_number_required on public.receipts, check (receipt_number is not null),
--    validated, where it is missing. Production has it since the Batch E data step D1
--    (2026-10-28): there it is left as it is when its definition is exactly this one and it is
--    validated; any other definition stops the migration. Where it is missing and a receipt
--    without a number exists, the migration stops before any change.
--
-- It rewrites and deletes no row and changes no existing table, function, trigger, policy or
-- grant. One transaction: the file holds its own begin and commit (as 146–149 do); a release
-- wrapper that adds its own transaction strips these two lines and keeps everything between.
-- No psql-only command. Restore: scripts/rollback/150_centre_deployment_mark_restore.sql.

begin;

set local lock_timeout = '5s';

do $$
declare v_def text; v_valid boolean;
begin
  if to_regnamespace('centre_security') is null then
    raise exception 'Migration 150: schema centre_security (migration 147) is missing' using errcode = '55000';
  end if;
  if to_regclass('centre_security.deployment') is not null
     or to_regprocedure('centre_security.guard_deployment()') is not null
     or to_regprocedure('centre_security.step_ok(jsonb)') is not null then
    raise exception 'Migration 150: an object of the same name already exists' using errcode = '55000';
  end if;
  if to_regclass('public.receipts') is null or to_regclass('public.receipt_number_counters') is null
     or to_regclass('public.profiles') is null or to_regclass('public.students') is null
     or to_regclass('public.groups') is null or to_regclass('public.enrollments') is null
     or to_regclass('public.charges') is null or to_regclass('auth.users') is null then
    raise exception 'Migration 150: a table the guard counts is missing' using errcode = '55000';
  end if;
  select pg_get_constraintdef(oid), convalidated into v_def, v_valid from pg_constraint
  where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required';
  if found and (v_def is distinct from 'CHECK ((receipt_number IS NOT NULL))' or not v_valid) then
    raise exception 'Migration 150: receipts_number_required exists with another definition (% , validated %)', v_def, v_valid
      using errcode = '55000';
  end if;
end $$;

-- ── The rule « every receipt has a number » (D12) ──────────────────────────────
-- Where it is missing: hold the table (no receipt is written meanwhile), refuse if any receipt
-- has no number, then add it validated. Where it is present and identical: nothing.
do $$
declare v_missing bigint;
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required') then
    return;
  end if;
  lock table public.receipts in access exclusive mode;
  select count(*) into v_missing from public.receipts where receipt_number is null;
  if v_missing > 0 then
    raise exception 'Migration 150: % receipt(s) without a number; nothing was changed', v_missing
      using errcode = '55000',
            hint = 'Number them with the reviewed historical-numbering step before applying 150; the migration rewrites no row.';
  end if;
  alter table public.receipts add constraint receipts_number_required check (receipt_number is not null);
end $$;

-- ── The mark (D5) ─────────────────────────────────────────────────────────────
create table centre_security.deployment (
  id boolean primary key default true constraint deployment_one_row check (id),
  centre_key text constraint deployment_key_form check (centre_key ~ '^[a-z][a-z0-9]{1,15}$'),
  state text not null default 'live' constraint deployment_state check (state in ('live', 'setup')),
  sheet_sha256 text constraint deployment_sheet_form check (sheet_sha256 ~ '^[0-9a-f]{64}$'),
  steps jsonb not null default '[]'::jsonb constraint deployment_steps_array check (jsonb_typeof(steps) = 'array'),
  opened_at timestamptz,
  sealed_at timestamptz,
  constraint deployment_setup_has_key check (state <> 'setup' or (centre_key is not null and sheet_sha256 is not null and opened_at is not null and sealed_at is null))
);
comment on table centre_security.deployment is
  'Which centre this database belongs to and whether it is in use (plan NCS-r3, migration 150). One row; guarded; no API access.';
alter table centre_security.deployment enable row level security;
revoke all on table centre_security.deployment from public, anon, authenticated, service_role;

-- One step record: exactly name, at, commit.
create function centre_security.step_ok(p_step jsonb)
returns boolean language plpgsql stable
set search_path = pg_catalog, pg_temp
as $function$
begin
  if jsonb_typeof(p_step) <> 'object'
     or (select array_agg(k order by k) from jsonb_object_keys(p_step) k) is distinct from array['at', 'commit', 'name']
     or jsonb_typeof(p_step->'name') <> 'string' or jsonb_typeof(p_step->'at') <> 'string' or jsonb_typeof(p_step->'commit') <> 'string'
     or p_step->>'name' !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$'
     or p_step->>'commit' !~ '^[0-9a-f]{40}$' then
    return false;
  end if;
  perform (p_step->>'at')::timestamptz;
  return true;
exception when others then
  return false;
end
$function$;
revoke all on function centre_security.step_ok(jsonb) from public, anon, authenticated, service_role;

create function centre_security.guard_deployment()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_added jsonb;
  v_busy text;
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'centre mark: the mark cannot be truncated' using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'centre mark: the mark cannot be deleted' using errcode = '55000';
  end if;
  if tg_op <> 'UPDATE' then
    raise exception 'centre mark: unexpected operation %', tg_op using errcode = '55000';
  end if;
  if new.id is distinct from old.id then
    raise exception 'centre mark: the row cannot be replaced' using errcode = '55000';
  end if;

  -- 1. Enrol: give a key to a live database that has none.
  if old.state = 'live' and old.centre_key is null and new.state = 'live' then
    if new.centre_key is null
       or new.sheet_sha256 is distinct from old.sheet_sha256 or new.steps is distinct from old.steps
       or new.opened_at is distinct from old.opened_at or new.sealed_at is distinct from old.sealed_at then
      raise exception 'centre mark: enrolling gives a key and changes nothing else' using errcode = '55000';
    end if;
    return new;
  end if;

  -- 2. Open: a live database without key enters set-up, only if it is empty.
  if old.state = 'live' and old.centre_key is null and new.state = 'setup' then
    if new.centre_key is null or new.sheet_sha256 is null or new.steps <> '[]'::jsonb then
      raise exception 'centre mark: opening needs a key and the sheet''s fingerprint, and records no step' using errcode = '55000';
    end if;
    select string_agg(t, ', ' order by n) into v_busy from (values
      (1, 'auth.users', exists (select 1 from auth.users)),
      (2, 'profiles', exists (select 1 from public.profiles)),
      (3, 'students', exists (select 1 from public.students)),
      (4, 'groups', exists (select 1 from public.groups)),
      (5, 'enrollments', exists (select 1 from public.enrollments)),
      (6, 'charges', exists (select 1 from public.charges)),
      (7, 'receipts', exists (select 1 from public.receipts)),
      (8, 'receipt_number_counters', exists (select 1 from public.receipt_number_counters where last_value > 1))
    ) v(n, t, busy) where busy;
    if v_busy is not null then
      raise exception 'centre mark: the database is not empty (%); it cannot be opened for set-up', v_busy using errcode = '55000';
    end if;
    new.opened_at := now();
    new.sealed_at := null;
    return new;
  end if;

  -- 3 and 4 apply to a database in set-up only.
  if old.state <> 'setup' then
    raise exception 'centre mark: a database in use with a key cannot be changed' using errcode = '55000';
  end if;
  if new.centre_key is distinct from old.centre_key or new.sheet_sha256 is distinct from old.sheet_sha256
     or new.opened_at is distinct from old.opened_at then
    raise exception 'centre mark: the key, the sheet''s fingerprint and the opening time never change' using errcode = '55000';
  end if;
  if jsonb_typeof(new.steps) <> 'array' or jsonb_array_length(new.steps) < jsonb_array_length(old.steps)
     or (select coalesce(jsonb_agg(e order by n), '[]'::jsonb) from jsonb_array_elements(new.steps) with ordinality x(e, n)
         where n <= jsonb_array_length(old.steps)) <> old.steps then
    raise exception 'centre mark: recorded steps are never changed or removed' using errcode = '55000';
  end if;
  if jsonb_array_length(new.steps) > jsonb_array_length(old.steps) + 1 then
    raise exception 'centre mark: one step is recorded at a time' using errcode = '55000';
  end if;
  if jsonb_array_length(new.steps) = jsonb_array_length(old.steps) + 1 then
    v_added := new.steps -> (jsonb_array_length(new.steps) - 1);
    if not centre_security.step_ok(v_added) then
      raise exception 'centre mark: a step record is exactly a name, a time and a 40-character commit' using errcode = '55000';
    end if;
  end if;

  -- 3. Progress: one step appended while in set-up.
  if new.state = 'setup' then
    if jsonb_array_length(new.steps) <> jsonb_array_length(old.steps) + 1 or new.sealed_at is not null then
      raise exception 'centre mark: in set-up, an update records exactly one step' using errcode = '55000';
    end if;
    return new;
  end if;

  -- 4. Seal: set-up → live, once, with or without the last step's record in the same update.
  if new.state = 'live' then
    new.sealed_at := now();
    return new;
  end if;

  raise exception 'centre mark: this change is not allowed' using errcode = '55000';
end
$function$;
revoke all on function centre_security.guard_deployment() from public, anon, authenticated, service_role;

create trigger deployment_guard before update or delete on centre_security.deployment
  for each row execute function centre_security.guard_deployment();
create trigger deployment_no_truncate before truncate on centre_security.deployment
  for each statement execute function centre_security.guard_deployment();
alter table centre_security.deployment enable always trigger deployment_guard;
alter table centre_security.deployment enable always trigger deployment_no_truncate;

insert into centre_security.deployment (id, centre_key, state) values (true, null, 'live');

-- ── Post-conditions ───────────────────────────────────────────────────────────
do $$
begin
  if (select count(*) from centre_security.deployment) <> 1
     or not exists (select 1 from centre_security.deployment where state = 'live' and centre_key is null and steps = '[]'::jsonb
                    and sheet_sha256 is null and opened_at is null and sealed_at is null) then
    raise exception 'Migration 150 after-check failed: the starting mark' using errcode = '55000';
  end if;
  if (select count(*) from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal and tgenabled = 'A') <> 2 then
    raise exception 'Migration 150 after-check failed: the guard is not ENABLE ALWAYS' using errcode = '55000';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required'
                 and convalidated and pg_get_constraintdef(oid) = 'CHECK ((receipt_number IS NOT NULL))') then
    raise exception 'Migration 150 after-check failed: receipts_number_required' using errcode = '55000';
  end if;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
             where has_schema_privilege(r, 'centre_security', 'usage')
                or has_table_privilege(r, 'centre_security.deployment', 'select, insert, update, delete, truncate, references, trigger')
                or has_function_privilege(r, 'centre_security.guard_deployment()', 'execute')
                or has_function_privilege(r, 'centre_security.step_ok(jsonb)', 'execute')) then
    raise exception 'Migration 150 after-check failed: an API role holds a privilege on the mark' using errcode = '55000';
  end if;
end $$;

commit;
