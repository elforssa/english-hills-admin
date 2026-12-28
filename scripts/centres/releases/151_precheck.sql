set transaction read only;
-- Release 151 pre-check (plan CRF-r2, « Pre-checks on real data (U1) », P1–P8), run by `centres update check`
-- (U1) on every live centre still at 150. Counts and yes/no values only: no name, address or record
-- content is selected. It prints one JSON line {"ok": …, "counts": {…}}; « ok » is false when a stop line
-- (P1, P2, P3, P5, P8) differs from its expected value. P4, P6 and P7 are information.
-- P8 counts the online lessons planned from now to 3 hours ahead; `check` runs again in `apply`, at the
-- start of the approved window, so the window must not be longer than that.
with
p1 as (select coalesce(max(version), '') as ceiling, count(*) filter (where version = '151') as rows_151
  from supabase_migrations.schema_migrations),
p2 as (select (select count(*) from public.center_modules) as rows,
  (select count(*) from public.center_modules where module_key = 'online') as online_rows,
  coalesce((select pg_get_constraintdef(c.oid) = 'CHECK ((module_key = ANY (ARRAY[''crm''::text, ''dismissal''::text, ''teacher_portal''::text, ''family_portal''::text, ''messages''::text, ''assessments''::text, ''certificates''::text, ''portfolios''::text])))'
    from pg_constraint c where c.conrelid = 'public.center_modules'::regclass and c.conname = 'center_modules_module_key_check'), false) as check_is_146),
p3 as (select count(*) as online_programmes, count(*) filter (where p.active) as offered
  from public.programmes p where p.system_line = 'online'),
p4 as (select count(*) as teachers, count(*) filter (where t.deleted_at is not null) as archived,
  count(*) filter (where btrim(t.email) = '' and t.deleted_at is null) as no_address_active,
  count(*) filter (where btrim(t.email) = '' and t.deleted_at is not null) as no_address_archived,
  count(*) filter (where t.email <> '' and btrim(t.email) = '') as spaces_only
  from public.teachers t),
p5 as (select count(*) as shared_real_addresses from (select lower(btrim(t.email)) from public.teachers t
  where btrim(t.email) <> '' group by 1 having count(*) > 1) d),
p6 as (select (select count(*) from public.teachers t where btrim(t.email) <> '' and t.email <> lower(btrim(t.email))) as not_normalised,
  coalesce((select c.convalidated from pg_constraint c where c.conrelid = 'public.teachers'::regclass and c.conname = 'teachers_email_normalized'), false) as normalised_rule_validated),
p7 as (select count(*) as accounts_on_archived from public.profiles pr join public.teachers t on t.id = pr.linked_teacher_id
  where t.deleted_at is not null),
p8 as (select count(*) as lessons_in_window from public.online_lessons l
  where l.status = 'scheduled' and l.ends_at > now() and l.starts_at < now() + interval '3 hours')
select json_build_object(
  'ok', p1.ceiling = '150' and p1.rows_151 = 0
    and p2.rows = 8 and p2.online_rows = 0 and p2.check_is_146
    and p3.online_programmes = 2 and p3.offered in (0, 2)
    and p5.shared_real_addresses = 0
    and (p3.offered = 0 or p8.lessons_in_window = 0),
  'counts', json_build_object(
    'p1_ceiling', p1.ceiling, 'p1_rows_151', p1.rows_151,
    'p2_rows', p2.rows, 'p2_online_rows', p2.online_rows, 'p2_check_is_146', p2.check_is_146,
    'p3_online_programmes', p3.online_programmes, 'p3_offered', p3.offered,
    'p4_teachers', p4.teachers, 'p4_archived', p4.archived, 'p4_no_address_active', p4.no_address_active,
    'p4_no_address_archived', p4.no_address_archived, 'p4_spaces_only', p4.spaces_only,
    'p5_shared_real_addresses', p5.shared_real_addresses,
    'p6_not_normalised', p6.not_normalised, 'p6_normalised_rule_validated', p6.normalised_rule_validated,
    'p7_accounts_on_archived', p7.accounts_on_archived,
    'p8_lessons_in_window', p8.lessons_in_window))::text
from p1, p2, p3, p4, p5, p6, p7, p8;
