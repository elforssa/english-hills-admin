-- Module on/off switches (plan MSW-r2, docs/architecture/plans/module-switches.md, ADR-020;
-- approved by the owner on 2026-12-05 with D1–D11 = A). Migration 146, after 145.
--
-- Additive only. It creates:
--  * table public.center_modules — one row per optional module: available (the supplier
--    allows this centre to use it), enabled (the director's switch), updated_at, updated_by.
--    Row-level security on, no policy, every privilege revoked from public, anon,
--    authenticated and service_role: reached only through the functions below;
--  * public.get_module_switches() — every row, for a signed-in caller with a real profile
--    (no profile and role 'pending' are refused); never anon;
--  * public.set_module_switch(p_key, p_enabled, p_expected_updated_at) — director only
--    (D6); refuses an unknown key, a module that is not available, and a stale version
--    (PT409, ADR-009); writes the row and one activity-log entry;
--  * schema module_security with module_security.is_on(p_key) — true only when the row
--    exists and both booleans are true; executable by no application role; called by no
--    existing function (the single place a later hardening, option B, will use).
-- Seed (D7 = A): the eight modules of the registry (src/lib/modules.mjs; parity test
-- scripts/test-module-parity.mjs), available and enabled, so nothing changes on release day.
--
-- It changes no existing table, function, policy, grant or row. `available` has no command:
-- only the operator (guarded release path, owner approval) or the « new center » script
-- changes it.
--
-- One transaction: the file holds its own begin and commit (as 144 and 145 do); a release
-- wrapper that adds its own transaction strips these two lines and keeps everything between.
-- No psql-only command. Restore: scripts/rollback/146_module_switches_restore.sql.

begin;

do $$
begin
  if to_regclass('public.center_modules') is not null or exists (select 1 from pg_namespace where nspname = 'module_security')
     or to_regprocedure('public.get_module_switches()') is not null
     or to_regprocedure('public.set_module_switch(text,boolean,timestamp with time zone)') is not null then
    raise exception 'Migration 146: an object of the same name already exists' using errcode = '55000';
  end if;
  if to_regprocedure('public.get_my_role()') is null then
    raise exception 'Migration 146: public.get_my_role() is missing' using errcode = '55000';
  end if;
end $$;

create table public.center_modules (
  module_key text primary key check (module_key in
    ('crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios')),
  available boolean not null default false,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on table public.center_modules is
  'Module on/off switches (plan MSW-r2, ADR-020). Effective state = available AND enabled; a missing row is off. Written only by set_module_switch (enabled) or the operator (available).';

alter table public.center_modules enable row level security;
revoke all on table public.center_modules from public, anon, authenticated, service_role;

insert into public.center_modules (module_key, available, enabled) values
  ('crm', true, true), ('dismissal', true, true), ('teacher_portal', true, true), ('family_portal', true, true),
  ('messages', true, true), ('assessments', true, true), ('certificates', true, true), ('portfolios', true, true);

create function public.get_module_switches()
returns table (module_key text, available boolean, enabled boolean, updated_at timestamptz)
language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
declare v_role text := public.get_my_role();
begin
  -- The service role has no profile; it reads the switches server-side for the module routes.
  if coalesce(auth.role(), '') <> 'service_role' and (v_role is null or v_role = 'pending') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return query select m.module_key, m.available, m.enabled, m.updated_at
    from public.center_modules m order by m.module_key;
end $$;

create function public.set_module_switch(p_key text, p_enabled boolean, p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare cur public.center_modules%rowtype; row public.center_modules%rowtype; v_email text;
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_enabled is null then
    raise exception 'Valeur invalide.' using errcode = '22023', hint = 'modules.value_invalid'; end if;
  select * into cur from public.center_modules where module_key = p_key for update;
  if not found then
    raise exception 'Module inconnu.' using errcode = '22023', hint = 'modules.unknown'; end if;
  if not cur.available then
    raise exception 'Module non inclus dans votre offre.' using errcode = '42501', hint = 'modules.unavailable'; end if;
  if cur.updated_at is distinct from p_expected_updated_at then
    raise exception 'Le module a changé ; rechargez.' using errcode = 'PT409', hint = 'modules.stale'; end if;
  if cur.enabled = p_enabled then
    raise exception 'Aucun changement.' using errcode = '22023', hint = 'modules.no_change'; end if;
  update public.center_modules set enabled = p_enabled, updated_at = clock_timestamp(), updated_by = auth.uid()
    where module_key = p_key returning * into row;
  select p.email into v_email from public.profiles p where p.id = auth.uid();
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), v_email, 'UPDATE', 'center_modules', null, array['enabled'],
    jsonb_build_object('module_key', p_key, 'enabled', cur.enabled),
    jsonb_build_object('module_key', p_key, 'enabled', row.enabled, 'kind', 'module_switch'));
  return jsonb_build_object('module_key', row.module_key, 'available', row.available, 'enabled', row.enabled,
    'updated_at', row.updated_at);
end $$;

create schema module_security;
revoke all on schema module_security from public, anon, authenticated, service_role;

create function module_security.is_on(p_key text)
returns boolean language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select coalesce((select m.available and m.enabled from public.center_modules m where m.module_key = p_key), false)
$$;

revoke all on function public.get_module_switches(), public.set_module_switch(text, boolean, timestamptz),
  module_security.is_on(text) from public, anon, authenticated, service_role;
grant execute on function public.get_module_switches() to authenticated, service_role;
grant execute on function public.set_module_switch(text, boolean, timestamptz) to authenticated;

notify pgrst, 'reload schema';

commit;
