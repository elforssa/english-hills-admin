-- Receipt template settings and the number prefix as a setting (plan RTP-r1,
-- docs/architecture/plans/receipt-template.md, ADR-023; approved by the owner on 2026-12-18
-- with D1–D8 and D10 = A, D9 = B). Migration 148, after 147.
--
-- It creates:
--  * table public.receipt_settings — one row (singleton): number_prefix (a capital letter then
--    1 to 5 capitals or digits), header_line1 and header_line2 (the two lines under the logo,
--    0 to 80 characters, no control character, printable by the PDF's built-in font: the
--    Windows Latin-1 set), updated_at, updated_by. Row-level security on, no policy, every
--    privilege revoked from public, anon, authenticated and service_role.
--    Starting row ('EH', 'Language Center', 'Centre Almaz, Casablanca'): English Hills' values,
--    in every database the migrations build, until the « new center » script replaces them.
--  * public.get_receipt_settings() — the row and prefix_locked (whether any receipt row exists,
--    voided and deleted ones included), for a signed-in caller with a real profile or the
--    service role; pending, no profile and anon are refused (42501), as get_module_switches().
--  * public.set_receipt_settings(p_data, p_expected_updated_at) — director only; known keys
--    only; values checked as the table checks them (22023, a hint per case); stale version
--    PT409 (ADR-009); one activity_log row per change. It locks the counter row first, then the
--    settings row (review note 2: one lock order).
--  * finance_security.guard_receipt_prefix() on public.receipt_settings, no API privilege: once
--    any receipt row exists it refuses an insert, a delete and a truncate of the settings row and
--    an update of number_prefix (review note 1), for every role and session that runs with
--    triggers enabled (22023, hint receipts.prefix_locked). It takes the counter row lock before
--    it looks, so a change and an issue never cross. Setting the same prefix again is no change.
--  * finance_security.receipt_line_ok(text) — the check of a line under the logo.
--
-- It re-creates one existing function, public.set_receipt_number(), from its latest cumulative
-- definition (migration 122). Its text differs from 122's only in the prefix: one declared
-- variable, the read of number_prefix after the counter update (so while the counter row is
-- held), the refusal of a missing settings row (55000) and the assembly line, where 'EH-'
-- becomes v_prefix || '-'. Same counter row « EH », same + 1, same year rule, at least five
-- digits. Its owner, security mode, search_path and privileges are kept (CREATE OR REPLACE).
--
-- It writes no receipt, charge, payment or counter value, changes no other table, function,
-- trigger, policy or grant, and refuses (55000) unless the two numbering bodies are 122's.
-- One transaction: the file holds its own begin and commit (as 146 and 147 do); a release
-- wrapper that adds its own transaction strips these two lines and keeps everything between.
-- No psql-only command. Restore: scripts/rollback/148_receipt_template_settings_restore.sql.

begin;

-- No receipt is issued while 148 applies: an issue holds this row until its payment commits.
select 1 from public.receipt_number_counters where series = 'EH' for update;

do $$
begin
  if to_regclass('public.receipt_settings') is not null
     or to_regprocedure('public.get_receipt_settings()') is not null
     or to_regprocedure('public.set_receipt_settings(jsonb,timestamp with time zone)') is not null
     or to_regprocedure('finance_security.guard_receipt_prefix()') is not null
     or to_regprocedure('finance_security.receipt_line_ok(text)') is not null then
    raise exception 'Migration 148: an object of the same name already exists' using errcode = '55000';
  end if;
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.set_receipt_number()'))
       is distinct from '05713de75008fb6a7506b02d68c9884d'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('finance_security.guard_receipt_number()'))
       is distinct from 'c0df0a97c1b6a861c2700bead3480277' then
    raise exception 'Migration 148: the numbering functions are not the migration 122 bodies' using errcode = '55000';
  end if;
  if to_regprocedure('public.get_my_role()') is null then
    raise exception 'Migration 148: public.get_my_role() is missing' using errcode = '55000';
  end if;
end $$;

-- ── The check of a line under the logo (D10 = A) ─────────────────────────────
-- At most 80 characters; no control character; only what the PDF's built-in Helvetica encodes
-- (WinAnsi): printable ASCII, U+00A0–U+00FF and the 27 Windows-1252 additions. The same rule
-- is pdfPrintable() in src/lib/receiptTemplate.mjs (scripts/test-receipt-settings-148.sql and
-- scripts/test-receipt-template.mjs check both on the same cases).
create function finance_security.receipt_line_ok(p_value text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select p_value is not null and char_length(p_value) <= 80
    and p_value ~ '^[\u0020-\u007E\u00A0-\u00FF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]*$'
$$;

-- ── The table ────────────────────────────────────────────────────────────────
create table public.receipt_settings (
  singleton boolean primary key default true check (singleton),
  number_prefix text not null check (number_prefix ~ '^[A-Z][A-Z0-9]{1,5}$'),
  header_line1 text not null default '' check (finance_security.receipt_line_ok(header_line1)),
  header_line2 text not null default '' check (finance_security.receipt_line_ok(header_line2)),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on table public.receipt_settings is
  'Receipt settings (plan RTP-r1, ADR-023): one row. The number prefix (fixed once a receipt exists) and the two lines under the logo. Written only by set_receipt_settings (director) or the operator; read by get_receipt_settings and set_receipt_number.';

alter table public.receipt_settings enable row level security;
revoke all on table public.receipt_settings from public, anon, authenticated, service_role;

-- The starting row (D3 = A): today's prefix and lines. Inserted before the guard exists.
insert into public.receipt_settings (number_prefix, header_line1, header_line2)
values ('EH', 'Language Center', 'Centre Almaz, Casablanca');

-- ── The prefix guard (D1 = A; review notes 1 and 2) ───────────────────────────
create function finance_security.guard_receipt_prefix()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp as $function$
begin
  -- The counter row first: an issue holds it until its payment commits, so a change waits for a
  -- payment being recorded and then sees its receipt. One lock order (review note 2): the
  -- statement-level trigger takes it before any settings row is locked (an UPDATE or DELETE
  -- locks its row before the row trigger runs); set_receipt_settings takes it before its own
  -- settings row lock.
  perform 1 from public.receipt_number_counters where series = 'EH' for update;
  if tg_level = 'STATEMENT' and tg_op <> 'TRUNCATE' then return null; end if;
  if tg_op = 'UPDATE' then
    if new.number_prefix is not distinct from old.number_prefix then return new; end if;
  end if;
  if exists (select 1 from public.receipts) then
    raise exception 'Le préfixe ne change plus après le premier reçu.'
      using errcode = '22023', hint = 'receipts.prefix_locked';
  end if;
  return case when tg_level = 'STATEMENT' then null when tg_op = 'DELETE' then old else new end;
end
$function$;

create trigger receipt_settings_counter_lock before insert or update or delete on public.receipt_settings
  for each statement execute function finance_security.guard_receipt_prefix();
create trigger receipt_settings_prefix_guard before insert or update or delete on public.receipt_settings
  for each row execute function finance_security.guard_receipt_prefix();
create trigger receipt_settings_no_truncate before truncate on public.receipt_settings
  for each statement execute function finance_security.guard_receipt_prefix();

-- ── Read ─────────────────────────────────────────────────────────────────────
create function public.get_receipt_settings()
returns table (number_prefix text, header_line1 text, header_line2 text, prefix_locked boolean, updated_at timestamptz)
language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
declare v_role text := public.get_my_role();
begin
  -- The service role has no profile; the receipt e-mail function reads the settings with it.
  if coalesce(auth.role(), '') <> 'service_role' and (v_role is null or v_role = 'pending') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return query select s.number_prefix, s.header_line1, s.header_line2, exists (select 1 from public.receipts), s.updated_at
    from public.receipt_settings s where s.singleton;
end $$;

-- ── Change (director only, D2 = A) ───────────────────────────────────────────
create function public.set_receipt_settings(p_data jsonb, p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  cur public.receipt_settings%rowtype; nxt public.receipt_settings%rowtype; v_email text;
  c_keys constant text[] := array['number_prefix', 'header_line1', 'header_line2'];
  k text; v text; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb; v_changed text[] := '{}'::text[];
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Valeurs invalides.' using errcode = '22023', hint = 'receipts.value_invalid'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if not k = any(c_keys) then
      raise exception 'Champ inconnu : %.', k using errcode = '22023', hint = 'receipts.unknown_key'; end if;
    if jsonb_typeof(p_data -> k) <> 'string' then
      raise exception 'Valeur invalide : %.', k using errcode = '22023', hint = 'receipts.value_invalid', detail = k; end if;
  end loop;
  -- One lock order (review note 2): the counter row, then the settings row.
  perform 1 from public.receipt_number_counters where series = 'EH' for update;
  select * into cur from public.receipt_settings where singleton for update;
  if not found then
    raise exception 'Réglages des reçus absents.' using errcode = '55000', hint = 'receipts.settings_missing'; end if;
  if cur.updated_at is distinct from p_expected_updated_at then
    raise exception 'Les réglages ont changé ; rechargez.' using errcode = 'PT409', hint = 'receipts.stale'; end if;
  foreach k in array c_keys loop
    continue when (p_data -> k) is null;
    v := btrim(p_data ->> k, chr(32) || chr(9));
    if k = 'number_prefix' then
      if v !~ '^[A-Z][A-Z0-9]{1,5}$' then
        raise exception 'Préfixe invalide : 2 à 6 caractères, une majuscule puis des majuscules ou des chiffres.'
          using errcode = '22023', hint = 'receipts.prefix_invalid', detail = k; end if;
    elsif char_length(v) > 80 then
      raise exception '80 caractères au plus.' using errcode = '22023', hint = 'receipts.line_too_long', detail = k;
    elsif not finance_security.receipt_line_ok(v) then
      raise exception 'Caractère non imprimable sur le reçu.' using errcode = '22023', hint = 'receipts.line_invalid', detail = k;
    end if;
    if (to_jsonb(cur) ->> k) is distinct from v then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(cur) -> k);
      v_new := v_new || jsonb_build_object(k, v);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then
    raise exception 'Aucun changement.' using errcode = '22023', hint = 'receipts.no_change'; end if;
  nxt := jsonb_populate_record(cur, v_new);
  -- The prefix guard refuses a prefix change once a receipt exists (receipts.prefix_locked).
  update public.receipt_settings set number_prefix = nxt.number_prefix, header_line1 = nxt.header_line1,
      header_line2 = nxt.header_line2, updated_at = clock_timestamp(), updated_by = auth.uid()
    where singleton returning * into nxt;
  select p.email into v_email from public.profiles p where p.id = auth.uid();
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), v_email, 'UPDATE', 'receipt_settings', null, v_changed, v_old,
    v_new || jsonb_build_object('kind', 'receipt_settings'));
  return jsonb_build_object('updated_at', nxt.updated_at, 'changed', to_jsonb(v_changed));
end $$;

-- ── Numbering: the prefix from the settings (122 body; only the prefix changes) ──
create or replace function public.set_receipt_number()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_next bigint;
  v_prefix text;
begin
  if new.receipt_number is not null then
    raise exception 'Receipt numbers are assigned by the database.' using errcode = '22023';
  end if;
  update public.receipt_number_counters set last_value = last_value + 1, updated_at = now()
  where series = 'EH' returning last_value into v_next;
  if v_next is null then
    raise exception 'Receipt number counter is missing.' using errcode = '55000';
  end if;
  select number_prefix into v_prefix from public.receipt_settings where singleton;
  if v_prefix is null then
    raise exception 'Receipt settings are missing.' using errcode = '55000';
  end if;
  new.receipt_number := v_prefix || '-' || to_char(public.business_date(clock_timestamp()), 'YYYY')
    || '-' || lpad(v_next::text, greatest(5, length(v_next::text)), '0');
  return new;
end
$function$;

-- ── Privileges ───────────────────────────────────────────────────────────────
revoke all on function public.set_receipt_number(), finance_security.guard_receipt_prefix(),
  finance_security.receipt_line_ok(text), public.get_receipt_settings(),
  public.set_receipt_settings(jsonb, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.get_receipt_settings() to authenticated, service_role;
grant execute on function public.set_receipt_settings(jsonb, timestamptz) to authenticated;

notify pgrst, 'reload schema';

commit;
