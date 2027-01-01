set transaction read only;
-- Release 152 pre-check (plan GCI-r1, « Pre-checks on real data », K1–K4), run by `centres update check`
-- (U1) on every live centre still at 151. Counts and yes/no values only: no name, address or record
-- content is selected. It prints one JSON line {"ok": …, "counts": {…}}; « ok » is false when a stop line
-- (K1, K2, K3) differs from its expected value. K4 is information (zero offered bands means the picker
-- shows the three words Business, Particulier, Préparation aux examens only).
with
k1 as (select coalesce(max(version), '') as ceiling, count(*) filter (where version = '152') as rows_152
  from supabase_migrations.schema_migrations),
k2 as (select coalesce((select pg_get_constraintdef(c.oid) = 'CHECK ((categorie = ANY (ARRAY[''Enfants''::text, ''Ados''::text, ''Adultes''::text, ''Business''::text, ''Particulier''::text, ''Préparation aux examens''::text])))'
    from pg_constraint c where c.conrelid = 'public.groups'::regclass and c.conname = 'groups_categorie_check' and c.contype = 'c'), false) as check_is_001,
  (to_regprocedure('lists_security.group_category()') is null and to_regprocedure('lists_security.band_in_groups()') is null
    and not exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname in ('groups_category_guard', 'age_bands_groups_guard'))) as names_absent),
k3 as (select count(*) as groups,
  count(*) filter (where g.categorie = 'Enfants') as enfants,
  count(*) filter (where g.categorie = 'Ados') as ados,
  count(*) filter (where g.categorie = 'Adultes') as adultes,
  count(*) filter (where g.categorie = 'Business') as business,
  count(*) filter (where g.categorie = 'Particulier') as particulier,
  count(*) filter (where g.categorie = 'Préparation aux examens') as examens,
  count(*) filter (where g.categorie is null) as none,
  count(*) filter (where g.categorie is not null and g.categorie not in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens')) as other
  from public.groups g),
k4 as (select count(*) as bands, count(*) filter (where b.active) as offered,
  count(*) filter (where b.code in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens')) as code_is_a_word
  from public.age_bands b)
select json_build_object(
  'ok', k1.ceiling = '151' and k1.rows_152 = 0
    and k2.check_is_001 and k2.names_absent
    and k3.other = 0,
  'counts', json_build_object(
    'k1_ceiling', k1.ceiling, 'k1_rows_152', k1.rows_152,
    'k2_check_is_001', k2.check_is_001, 'k2_names_absent', k2.names_absent,
    'k3_groups', k3.groups, 'k3_enfants', k3.enfants, 'k3_ados', k3.ados, 'k3_adultes', k3.adultes,
    'k3_business', k3.business, 'k3_particulier', k3.particulier, 'k3_examens', k3.examens,
    'k3_none', k3.none, 'k3_other', k3.other,
    'k4_bands', k4.bands, 'k4_offered', k4.offered, 'k4_code_is_a_word', k4.code_is_a_word))::text
from k1, k2, k3, k4;
