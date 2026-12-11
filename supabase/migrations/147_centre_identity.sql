-- Centre identity: branding and contacts from settings (plan BRC-r3,
-- docs/architecture/plans/branding-contacts.md, ADR-021; approved by the owner on 2026-12-07
-- as architecture only, D1–D10 = A). Migration 147, after 146. Pull request 1 of the plan.
--
-- It creates:
--  * schema centre_security: the field predicates (one small immutable function per check,
--    shared by the column checks, the command and the seed so the three never disagree), the
--    logo helpers, and the two helpers short_name() and staff_email_domain() for database
--    functions. Executable by no application role;
--  * table public.centre_identity — exactly one row (fixed boolean key): name, short_name,
--    tagline, email, phone1, phone2, whatsapp, address (line breaks allowed), city, hours_text,
--    website, facebook, instagram, staff_email_domain, updated_at, updated_by;
--  * table public.centre_logo — at most one row: bytes (PNG or JPEG, at most 512 000 bytes,
--    signature checked against mime), mime, width, height; sha256 and has_alpha computed by
--    the database from the bytes (has_alpha: a PNG whose header declares colour type 4 or 6);
--  * both tables: row-level security on, no policy, every privilege revoked from public, anon,
--    authenticated and service_role (the pattern of center_modules, 146);
--  * public.get_centre_identity() and public.get_centre_logo() — service_role only (the
--    application's server-side read; never anon, never a browser);
--  * public.set_centre_identity(p_data, p_expected_updated_at), public.set_centre_logo(…) and
--    public.clear_centre_logo(p_expected_updated_at) — director only (D2), version check
--    (PT409, ADR-009), one activity-log row each (never the logo bytes).
-- staff_email_domain has no command: the seed sets it, later only the operator on the owner's
-- approval or the « new center » script.
--
-- It re-creates four functions of migration 123 (their latest definitions), after checking
-- that each current body is exactly the 123 body (md5 of prosrc). CREATE OR REPLACE keeps
-- their signature, owner, security mode, search_path and grants. The only change in each
-- body: « Accueil English Hills » becomes 'Accueil ' || centre_security.short_name(), the
-- fallback name 'English Hills' becomes centre_security.short_name(), and the domain literal
-- 'english-hills.com' becomes nullif(centre_security.staff_email_domain(), '') (the test is
-- skipped when the domain is empty). scripts/test-centre-identity-equivalence.mjs proves it.
--
-- Seed (written for D10 = A): one identity row from the values the pages show today, except
-- email (the stored card's address when usable, otherwise the pages') and phone2 / facebook /
-- instagram (the stored card's value when usable, otherwise empty). « Usable »: the
-- app_config row center_info exists, reads as a JSON object, the field is a JSON string, not
-- blank once trimmed, not a placeholder (the card's built-in defaults for phone2, facebook and
-- instagram), and passes the column's predicate. Nothing stored can make the insert fail.
-- The logo row is seeded from public/eh-logo.png (hex literal; a test compares its digest).
-- app_config is not changed: no row, policy or grant.
--
-- One transaction: the file holds its own begin and commit; a release wrapper that adds its
-- own transaction strips these two lines and keeps everything between. No psql-only command.
-- Restore: scripts/rollback/147_centre_identity_restore.sql.

begin;

do $$
begin
  if to_regclass('public.centre_identity') is not null or to_regclass('public.centre_logo') is not null
     or exists (select 1 from pg_namespace where nspname = 'centre_security')
     or to_regprocedure('public.get_centre_identity()') is not null
     or to_regprocedure('public.get_centre_logo()') is not null
     or to_regprocedure('public.set_centre_identity(jsonb,timestamp with time zone)') is not null
     or to_regprocedure('public.set_centre_logo(bytea,text,integer,integer,timestamp with time zone)') is not null
     or to_regprocedure('public.clear_centre_logo(timestamp with time zone)') is not null then
    raise exception 'Migration 147: an object of the same name already exists' using errcode = '55000';
  end if;
  if to_regprocedure('public.get_my_role()') is null or to_regprocedure('public.phone_e164(text)') is null then
    raise exception 'Migration 147: public.get_my_role() or public.phone_e164(text) is missing' using errcode = '55000';
  end if;
  -- The four bodies replaced below must be exactly those of migration 123.
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_message_recipients()'))
       is distinct from '2d56453d87e955313079a680269f186b'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_send_message(text,text,text,uuid,uuid)'))
       is distinct from '442e6236a539161f6f3457b472ad4eb0'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_my_messages(text,timestamp with time zone)'))
       is distinct from '5c9ebaccefea31ef84c99b5e2b0da750'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('portal_security.check_family_address(text,text)'))
       is distinct from '64a7f4a504a1a6ec25aa1cc3d47bc69a' then
    raise exception 'Migration 147: a portal function body is not the expected 123 body' using errcode = '55000';
  end if;
end $$;

-- ── Predicates ───────────────────────────────────────────────────────────────
create schema centre_security;
revoke all on schema centre_security from public, anon, authenticated, service_role;

-- Text of at most p_max characters with no control character (line breaks only when allowed).
create function centre_security.text_ok(p_value text, p_max integer, p_multiline boolean default false)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select p_value is not null and char_length(p_value) <= p_max
    and (case when p_multiline then replace(p_value, E'\n', '') else p_value end) !~ '[[:cntrl:]]'
$$;
create function centre_security.name_ok(p_value text, p_max integer)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select centre_security.text_ok(p_value, p_max) and btrim(p_value) <> ''
$$;
create function centre_security.email_ok(p_value text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select centre_security.text_ok(p_value, 254) and p_value ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
$$;
create function centre_security.link_ok(p_value text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select centre_security.text_ok(p_value, 300) and (p_value = '' or p_value ~ '^https://[^[:space:]/?#]+\.[^[:space:]]+$')
$$;
create function centre_security.phone_ok(p_value text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select centre_security.text_ok(p_value, 40) and (p_value = ''
    or (public.phone_e164(p_value) is not null and not public.phone_is_placeholder(public.phone_e164(p_value))))
$$;
create function centre_security.domain_ok(p_value text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select centre_security.text_ok(p_value, 253) and (p_value = '' or p_value ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
$$;
-- The first bytes are the signature of the declared type.
create function centre_security.logo_signature_ok(p_bytes bytea, p_mime text)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select p_bytes is not null and case p_mime
    when 'image/png' then octet_length(p_bytes) >= 33 and substring(p_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea
      and substring(p_bytes from 13 for 4) = '\x49484452'::bytea
    when 'image/jpeg' then octet_length(p_bytes) >= 4 and substring(p_bytes from 1 for 3) = '\xffd8ff'::bytea
    else false end
$$;
-- For a PNG, the width and height declared in its header (big-endian, IHDR); null otherwise.
create function centre_security.png_dimension(p_bytes bytea, p_offset integer)
returns integer language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select case when octet_length(p_bytes) >= 33 and substring(p_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea then
    (get_byte(p_bytes, p_offset) << 24) | (get_byte(p_bytes, p_offset + 1) << 16)
      | (get_byte(p_bytes, p_offset + 2) << 8) | get_byte(p_bytes, p_offset + 3) end
$$;
-- True only for a PNG whose header declares a transparency channel (colour type 4 or 6).
create function centre_security.logo_has_alpha(p_bytes bytea)
returns boolean language sql immutable parallel safe
set search_path = pg_catalog, pg_temp as $$
  select coalesce(octet_length(p_bytes) >= 33 and substring(p_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea
    and get_byte(p_bytes, 25) in (4, 6), false)
$$;

-- ── Tables ───────────────────────────────────────────────────────────────────
create table public.centre_identity (
  singleton boolean primary key default true check (singleton),
  name text not null check (centre_security.name_ok(name, 120)),
  short_name text not null check (centre_security.name_ok(short_name, 40)),
  tagline text not null default '' check (centre_security.text_ok(tagline, 160)),
  email text not null check (centre_security.email_ok(email)),
  phone1 text not null default '' check (centre_security.phone_ok(phone1)),
  phone2 text not null default '' check (centre_security.phone_ok(phone2)),
  whatsapp text not null default '' check (centre_security.phone_ok(whatsapp)),
  address text not null default '' check (centre_security.text_ok(address, 300, true)),
  city text not null default '' check (centre_security.text_ok(city, 80)),
  hours_text text not null default '' check (centre_security.text_ok(hours_text, 200)),
  website text not null default '' check (centre_security.link_ok(website)),
  facebook text not null default '' check (centre_security.link_ok(facebook)),
  instagram text not null default '' check (centre_security.link_ok(instagram)),
  staff_email_domain text not null default '' check (centre_security.domain_ok(staff_email_domain)),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on table public.centre_identity is
  'Centre identity (plan BRC-r3, ADR-021): one row. Written only by set_centre_identity (director) or the operator (staff_email_domain); read by get_centre_identity (service_role) and the centre_security helpers.';

create table public.centre_logo (
  singleton boolean primary key default true check (singleton),
  bytes bytea not null check (octet_length(bytes) between 1 and 512000),
  mime text not null check (mime in ('image/png', 'image/jpeg')),
  width integer not null check (width between 64 and 2000),
  height integer not null check (height between 64 and 2000),
  sha256 text generated always as (encode(sha256(bytes), 'hex')) stored,
  has_alpha boolean generated always as (centre_security.logo_has_alpha(bytes)) stored,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (centre_security.logo_signature_ok(bytes, mime)),
  check (mime <> 'image/png' or (width = centre_security.png_dimension(bytes, 16) and height = centre_security.png_dimension(bytes, 20)))
);
comment on table public.centre_logo is
  'Centre logo (plan BRC-r3, D4): PNG or JPEG, at most 512 000 bytes. Written only by set_centre_logo / clear_centre_logo (director); read by get_centre_logo (service_role).';

alter table public.centre_identity enable row level security;
alter table public.centre_logo enable row level security;
revoke all on table public.centre_identity, public.centre_logo from public, anon, authenticated, service_role;

-- ── Seed ─────────────────────────────────────────────────────────────────────
do $$
declare
  v_raw text; v_card jsonb;
  -- The card's built-in defaults that no page shows (CENTER_INFO_DEFAULT at the baseline).
  c_placeholders constant jsonb := jsonb_build_object(
    'phone2', '+212 6XX-XXXXXX', 'facebook', 'https://facebook.com/englishhills',
    'instagram', 'https://instagram.com/englishhills');
  v_email text; v_phone2 text; v_facebook text; v_instagram text;
begin
  select c.value into v_raw from public.app_config c where c.key = 'center_info';
  begin
    v_card := v_raw::jsonb;
  exception when others then
    v_card := null;
  end;
  if jsonb_typeof(v_card) is distinct from 'object' then v_card := null; end if;

  -- usable(field): a JSON string, trimmed, not blank, not a placeholder, accepted by its predicate.
  select case when jsonb_typeof(v_card -> 'email') = 'string' and btrim(v_card ->> 'email') <> ''
      and centre_security.email_ok(btrim(v_card ->> 'email')) then btrim(v_card ->> 'email') end into v_email;
  select case when jsonb_typeof(v_card -> 'phone2') = 'string' and btrim(v_card ->> 'phone2') <> ''
      and btrim(v_card ->> 'phone2') is distinct from c_placeholders ->> 'phone2'
      and centre_security.phone_ok(btrim(v_card ->> 'phone2')) then btrim(v_card ->> 'phone2') end into v_phone2;
  select case when jsonb_typeof(v_card -> 'facebook') = 'string' and btrim(v_card ->> 'facebook') <> ''
      and btrim(v_card ->> 'facebook') is distinct from c_placeholders ->> 'facebook'
      and centre_security.link_ok(btrim(v_card ->> 'facebook')) then btrim(v_card ->> 'facebook') end into v_facebook;
  select case when jsonb_typeof(v_card -> 'instagram') = 'string' and btrim(v_card ->> 'instagram') <> ''
      and btrim(v_card ->> 'instagram') is distinct from c_placeholders ->> 'instagram'
      and centre_security.link_ok(btrim(v_card ->> 'instagram')) then btrim(v_card ->> 'instagram') end into v_instagram;

  insert into public.centre_identity (name, short_name, tagline, email, phone1, phone2, whatsapp, address, city,
    hours_text, website, facebook, instagram, staff_email_domain)
  values ('English Hills Language Center', 'English Hills', 'Learn Today, Lead Tomorrow',
    coalesce(v_email, 'contact@english-hills.com'), '+212 6 64 23 90 91', coalesce(v_phone2, ''), '+212 6 64 23 90 91',
    E'Almaz 2, Hills Business Center\nBâtiment B, Bureau 6', 'Casablanca', E'Lun–Dim : 9h – 20h',
    'https://english-hills.com', coalesce(v_facebook, ''), coalesce(v_instagram, ''), 'english-hills.com');
end $$;

-- The logo of public/eh-logo.png (677 × 369, PNG with a transparency channel); sha256
-- 8cc7c060ec187a5f4b401280db12a59ec544d1e95ed82fe05f9275422e6c1619 (checked in scripts/test-centre-identity.sql).
insert into public.centre_logo (bytes, mime, width, height) values (decode(
'89504e470d0a1a0a0000000d49484452000002a50000017108060000004a9fd19600001000494441547801ec7d07805e45b5ff393373effddab614202082a2a8803c1114eb139f15107b62e1e943ff8a4f7da048af59f459515078a2c102220824f48e20'
|| '45b1a06083a08222a2d494cd96afdc36f3ff9dfbed976c92dd4d4836210973b9e74e3f73ce6fcecc9c3bf7cba2c85f1e018f8047c023e011f00878043c021e81a71801ef943ec503e0bbf70878049e0e08781d3d021e018f8047604d0878a7744d08f972'
|| '8f8047c023e011f00878043c021e810d8ec07a3ba51b5c42df8147c023e011f00878043c021e018fc0168f80774ab7f821f60a7a043c025b00025e058f8047c023b0c523e09dd22d7e88bd821e018f8047c023e011f0087804367d049e7aa774d3c7c84b'
|| 'e811f00878043c021e018f8047c023b08111f04ee90606d8b3f70878043c029b02025e068f8047c023b0a923e09dd24d7d84bc7c1e018f8047c023e011f00878049e06086c014ee9d36094bc8a1e018f8047c023e011f0087804b67004bc53ba850fb057'
|| 'cf23e011f0084c09029e8947c023e011d8c00878a7740303ecd97b043c021e018f8047c023e011f008ac1901ef9412ad19255fc323e011f00878043c021e018f8047608322e09dd20d0aaf67ee11f00878043c026d04fcd323e011f0084c8e80774a27c7'
|| 'c7977a043c021e018f8047c023e011f0086c0404bc533a05207b161e018f8047c023e011f00878043c02eb8780774ad70f3fdfda23e011f0087804360e02be178f8047600b47c03ba55bf8007bf53c021e018f8047c023e011f0086c0e0878a774531825'
|| '2f8347c023e011f00878043c021e81a73902de297d9a1b8057df23e011f0083c5d10f07a7a043c029b3602de29ddb4c7c74be711f00878043c021e018f8047e0698180774ab78861f64a78043c021e018f8047c023e011d8bc11f04ee9e63d7e5e7a8f80'
|| '47c023e011d85808f87e3c021e810d8a80774a3728bc9eb947c023e011f00878043c021e018fc0da20e09dd2b54169cbafe335f40878043c021e018f8047c023f09422e09dd2a7147edfb947c023e011f0083c7d10f09a7a043c029321e09dd2c9d0f165'
|| '1e018f8047c023e011f00878043c021b0501ef946e1498b7fc4ebc861e018f8047c023e011f0087804d60701ef94ae0f7abead47c023e011f0087804361e02be278fc0168d80774ab7e8e1f5ca79043c021e018f8047c023e011d83c10f04ee9e6314e5b'
|| 'be945e438f8047c023e011f00878049ed60878a7f4693dfc5e798f8047c023e011783a21e075f5086cca0878a774531e1d2f9b47c023e011f00878043c021e81a70902de297d9a0cf496afa6d7d023e011f00878043c021e81cd1901ef946ecea3e765f7'
|| '0878043c021e018fc0c644c0f7e511d8800878a7740382eb597b043c021e018f8047c023e011f008ac1d02de295d3b9c7cad2d1f01afa147c023e011f00878043c024f2102de297d0ac1f75d7b043c021e018f8047e0e98580d7d623303102de299d181b'
|| '5fe211f00878043c021e018f8047c023b09110f04ee94602da77b3e523e035f40878043c021e018f804760dd11f04ee9ba63e75b7a043c021e018f8047c023b07111f0bd6dc10878a7740b1e5caf9a47c023e011f00878043c021e81cd0501ef946e2e23'
|| 'e5e5dcf211f01a7a043c021e018f8047e0698c80774a9fc683ef55f70878043c021e018fc0d30d01afefa68b80774a37ddb1f19279043c021e018f8047c023e01178da20e09dd2a7cd507b45b77c04bc861e018f8047c023e011d87c11f04ee9e63b765e'
|| '728f8047c023e011f0087804363602bebf0d8680774a3718b49eb147c023e011f00878043c021e018fc0da22e09dd2b545cad7f3086cf908780d3d021e018f8047c023f09421e09dd2a70c7adfb147c023e011f00878043c024f3f04bcc61321e09dd289'
|| '90f1f91e018f8047c023e011f00878043c021b0d01ef946e34a87d471e812d1f01afa147c023e011f0087804d61501ef94ae2b72be9d47c023e011f00878043c021e818d8fc016dba3774ab7d8a1f58a79043c021e018f8047c023e011d87c10f04ee9e6'
|| '33565e528fc0968f80d7d023e011f00878049eb60878a7f4693bf45e718f8047c023e011f00878049e8e086caa3a7ba774531d192f9747c023e011f00878043c021e81a71102de297d1a0db657d523b0e523e035f40878043c021e81cd1501ef946eae23'
|| 'e7e5f60878043c021e018f8047c023f05420b081faf44ee90602d6b3f50878043c021e018f8047c023e011587b04bc53baf658f99a1e018fc0968f80d7d023e011f00878049e2204bc53fa1401efbbf50878043c021e018f8047c023f0f444607cadbd53'
|| '3a3e2e3ed723e011f00878043c021e018f8047602322e09dd28d08b6efca23e011d8f211f01a7a043c021e018fc0ba21e09dd275c3cdb7f20878043c021e018f8047c023e0119842049e84533a85bd7a561e018f8047c023e011f00878043c021e813108'
|| '78a7740c183eea11f00878049e7204bc001e018f8047e0698a80774a9fa603efd5f60878043c021e018f8047c023b02921b0319dd24d496f2f8b47c023e011f00878043c021e018fc0268480774a37a1c1f0a278043c021e81f547c073f00878043c029b'
|| '2702de29dd3cc7cd4bed11f00878043c021e018f8047608b4260b3724ab728e4bd321e018f8047c023e011f00878043c02cb11f04ee972287cc423e011f008780488c883e011f00878049e1204bc53fa94c0ee3bf50878043c021e018f8047c023e01118'
|| '8bc0d3cb291dabb98f7b043c021e018f8047c023e011f0086c320878a77493190a2f8847c023e011d83210f05a78043c021e817541c03ba5eb829a6fe311f00878043c021e018f8047c02330a50878a7f449c1e92b7b043c021e018f8047c023e011f008'
|| '6c0804bc53ba2150f53c3d021e018f804760dd11f02d3d021e81a72502de297d5a0ebb57da23e011f00878043c021e018fc0a68580774a37ee78f8de3c021e018f8047c023e011f0087804c641c03ba5e380e2b33c021e018f8047607346c0cbee11f008'
|| '6c8e0878a774731c352fb347c023e011f00878043c021e812d0c01ef946e6603eac5f50878043c021e018f8047c023b02522e09dd22d7154bd4e1e018f8047c023b03e08f8b61e018fc0538080774a9f02d07d971e018f8047c023e011f00878043c022b'
|| '23e09dd295f1d8f2535e438f8047c023e011f00878043c029b2002de29dd0407c58be411f00878043c029b37025e7a8f8047e0c923e09dd2278f996fe111f00878043c021e018f8047c02330c50878a7748a01ddf2d9790d3d021e018f8047c023e011f0'
|| '084c3d02de299d7a4c3d478f8047c023e011f008ac1f02beb547e0698880774a9f8683ee55f60878043c021e018f8047c023b0a921e09dd24d6d44b67c79bc861e018f8047c023e011f00878045643c03ba5ab41e2333c021e018f8047c023b0b923e0e5'
|| 'f7086c7e0878a774f31b332fb147c023e011f00878043c021e812d0e01ef946e7143bae52be435f40878043c021e018f804760cb43c03ba55bde987a8d3c021e018f8047c023b0be08f8f61e818d8e80774a373ae4be438f8047c023e011f00878043c02'
|| '1e815511f04ee9aa88f8f4968f80d7d023e011f00878043c021e814d0e01ef946e7243e205f20878043c021e018fc0e68f80d7c023f06411f04ee99345ccd7f70878043c021e018f8047c023e011987204bc533ae5907a865b3e025e438f8047c023e011'
|| 'f0087804a61a01ef944e35a29e9f47c023e011f00878043c02eb8f80e7f0b443c03ba54fbb21f70a7b043c021e018f8047c023e011d8f410f04ee9a637265ea22d1f01afa147c023e011f00878043c02ab20e09dd25500f1498f8047c023e011f0087804'
|| 'b60404bc0e9b1b02de29dddc46cccbeb11f00878043c021e018f8047600b44c03ba55be0a07a95b67c04bc861e018f8047c023e011d8d210f04ee99636a25e1f8f8047c023e011f0087804a60201cf632323e09dd28d0cb8efce23e011f00878043c021e'
|| '018f8047607504bc53ba3a263ec723b0e523e035f40878043c021e018fc0268680774a37b101f1e278043c021e018f8047c023b06520e0b578720878a7f4c9e1e56b7b043c021e018f8047c023e011f0086c0004bc53ba0140f52c3d025b3e025e438f80'
|| '47c023e011f0084c2d02de299d5a3c3d378f8047c023e011f00878043c025383c0d38c8b774a9f6603eed5f50878043c021e018f8047c023b02922e09dd24d7154bc4c1e812d1f01afa147c023e011f00878045642c03ba52bc1e1131e018f8047c023e0'
|| '11f0087804b61404362f3dbc53ba798d9797d623e011f00878043c021e018fc0168980774ab7c861f54a7904b67c04bc861e018f8047c023b06521e09dd22d6b3cbd361e018f8047c023e011f0087804a60a818dcac73ba51b156edf9947c023e011f008'
|| '78043c021e018fc0780878a7743c547c9e47c023b0e523e035f40878043c021e814d0a01ef946e52c3e185f10878043c021e018f8047c023b0e520f06434d9ec9cd237bef103d5fefef9e19351d2d79d1a049c733c359c363e1791bdbfbf5f49b8f17bf7'
|| '3d7a043c021e018f8047c023b02604361ba774fefcf9fae56f9a3dad11d4c21b16fe528fa7d8719f9f37eb9023bfb2d3919ffbf6738ffdc2593b1f7ac23710fedfce9f3ae1ebcffb74ff69bde3b591bcfefeb34b1f3fee94dd0f39f1f43d8efcfc375f74'
|| 'f497e6bdf088cf7f63b74f7feeb4177ce2842fbfe0a04ff74fd896c8b1f4f7a9cf9df93c098ffcdcbc9d8ef8dc19cf3af273a7ef74f8f1ffb7c32db738237d8c47fdfda74e3beef367eefe99134fffb723fabfb19b50ff29dfddedb0134fdd5564bef34e'
|| '178cd74ef2fa4f3977ab63bff0b59dbff4a5793d925e13c12133d71e7248347ff6276a371dd3ffeceb8f3efadf6e3ce6c43d7e725cff8b7fd2fff9175f7be267f7b8eac4cffedb15c71db7f5448edb6973e6942e39fef81de61fd3ff9ceb4f3d75da9afa'
|| '9cacfc9ef9f3c3f973bff4ccf9479ff8c21b3ef7b967896ce3d59771bfa2bfff3922df8d9ffdec1e379ef8c53d6e38e6c43daf3ce6c4975c737cff5ee71f7efc0eee965bc6c5183aabab0e3df2b9371e72cc1e5f7ac51b5e4457fde44547edf2f23d4e7b'
|| 'c7075e705e7f7ff778fdf93c8fc0da23e06b7a043c021e018fc05422b0d938a557fdfad7a5242fedf2d0bf1ef9cec0130397bff25dc75cf9d68f9e72e9bb3e7ecac56ffac04917eff7a1cf5d72c90dbf3ce727bfb9ff7b57fef8d7dfbfe4da5f7dff273f'
|| 'bfe7eccbaeffedd9d7ddfac7ef5d7edd5de7bfe3635fbd64df0f7df6d27d0ffaec656ffbe8e72f7be5bb8eb8fc55b38fb972c1cf7e7de9cdb7dff7fd9b7ff1a773aebaf1f7e75c74f9cf7e78f155bf39f7c65bff7cee2f7ffbcf73aebfed8f17bee3135f'
|| 'baf48d1feabf74df0f9f7ce9db3ffea58b671f7acac56ffde8172f7dd19b0fb9fcda5bfe70f6b53fbeeb0757fde4b73fb8e627bff9e1e5d7dff5c3cb6fb8f39c2b6efdf5f7bffac3cf5d70c0c15fb8f0eda0f71efad5f9ef38f8f397ecfb5fc75df6de43'
|| 'bf72d53577dc7fc9a537de79eed5b7dd75ce35b7fce107975e7fc70f7e74e5cfcefdd96fff7eeef53ffdfd0f4f3ce37397eef7e1cf5e26f44ef4fff683bf80b6fd17bfe753a75d76e195379d3fff92db3e77fdcf6f9db5268378e0e28b774f165cf3cd3b'
|| 'affbf9fcc717fef6a2df5d78c9f7efbbeaa6b3fe72f58ddffed365377cebfe05377cebcf17f2e0d5af00001000494441545df3adbf5c72fdb77e7fd1f5dfbbe41dff75fe05fbbff74717ecfb9ef32fdbf7fde77fef256fbce04bcfde733e2dfcd7450f5d'
|| '71db797fbff6c7a7fdf1822b9f397ff6ec715f0ed6248f94fffda181ee5f5e7fd3fbff76c36ddfb977c175e7fefaea5b2fbaf080f75c38ffedef3f5fe8fcb7bce7fc8b111f3cfdfb3fba6ffe35f3eebde8ca6ffdf1bcabcebce7a2cbbef5e72b7e7ce6df'
|| '2ebdfecc87aeb8e95b4bafbaf9fb977deedb175df4a639175d7cc0072efcd15be65c70f61bde76c105fbcdbe70ab2b6e9effb7eb7f7af6df6ebaed3bdd4b46e66de3f459d3349d31f4f0dfe7fce9e69b7b2672be453e4f1e018f8047c023e011f0086c5c'
|| '04c6754a37ae086bd7db0fbffad5467360e0a1edb7dffe5ea5c3d70f0d37f7bbefc1470ef8fd9ffef1b6c797a56ffbf3df9e786b58dde67579d8fbaa4475bd42d766bedc05bd2fd7e5192f3395e92faff4cc7ad31ffffcd05bfff1c8e0010ffc6be95bee'
|| 'fbc792031e5992bce5b1a5c97ea9aabed186dd7b245c79a10b7b772ff5ccda5d5766bea8e5ca7b2e19767bf56ef5acd72fbcfff103fef68fa507fcf5a18103eeb9efd1b7dd75f7436ffbf3834f1c309286fba7bafa72559ef61217f6ec9d05bd7bebea8c'
|| '9743965798dad6aff9db3f07defed70717bff3818707def9cbdfdef78efb1e5af2d67f3c563fe097bffdebbe4369f0ef5677ed6eca33fe2de5ae3d6ad376d823573d2f5a52e73d389cbee75f1f5ebaef830f0f1ef0a7079e38e0ee3f3f22e15bfffec8e0'
|| 'db7ebff0ef0794fbb67d2d957a5e493a2a4d86a0738e2f3a73de36d358bf6e5b1dec373d756fda8e83576d93abbda6b792bd66656aaf9e91e65edb66fa25cfc8f9a53b52f8a6c13fdefbeee4fe07dfddfacbdf660ffff9fed9b56523efda81cc3b9e91a9'
|| 'fda6d7d357cc68e42fde56954b33172d5ae7cff93d61c03394dea62b4ef6e8abc7af787ea57bffe17bfef2cefac2fb660ffef14fb3b3fbff3ebbf1e7bfcd2e3fbef41d5b37ed6b9e654a2fd99ecd4b66e5f492ed29d86b5bab5e3c7d247df13352f59aec'
|| 'bebfbf55ffed91770eff61e13be37bfef6aee0e127de55ffd303efac0eb7de362db52fdf5a857bf4e4bc67d448f7981e94661a4bffccad1d990c375fe611f00878043c021e018fc0c64560b3714a018bbbf7aeab1fdab63ce37fab65736a92c49932c604'
|| 'a52e33dcc88d29f79846ca3ab65a9b4ab74a9c5119072ab1a452c720a755189ac469937160121b6865cada71a42de24411b08838cf0d67b962e61213871c95ba540e9e8e02a374c920cfb08a8c3665f836912115ea8c43955250503b6e546c95425f3aa3'
|| 'c8a42e0c1a890e82f23413e72243a411d7b92a29cb254ed09f3325ae279629281794417694eb38371a6542c6eac8e42a34a8a35117fa5403e62e076c26bdb3a186996674d0ed72d34d4a573270027c35cb2a485baac656d5f25455e396eece33d3e76c50'
|| '4be2a027cf836ece8352da0c6a3633a566436fa503a59b711627cd6cd1cc996bec7b22c12a49eaa2469c55d2d4d69c5341ab65a6930a7a923c986139e88eb3a0ab9506b52c0ff09d5d078da62ac589aee6b90a9a4d55c9325571564579a681983149d3f4'
|| '910ba63b17549bada05bb920a2cc74871887fab03249ca65a786dc7072656328bf6169b33982415e67f927d2cbe77b049e0402beaa47c023e011f0088c41008ed898d466105db0a03fd97a5ad7195149df4e6ce15428826b4519a256c147d421a5962947'
|| '3a01e56cc89122c76db2455c53ce6d62e4935228e7828a38e976bcd39684c7ea64599195ba84b62b912ef83b9475fa5929a4a028b7055f450e61c16b941fa15fa92fedad822c28cf858a72853edbe48875bd515fe3a845165cd28c75925190e51459a2d0'
|| '32e93c27e51c695068738a72076a87256b29729654dca2103dd68c461b471cc7c49925cbeceedd755747eb71e9347506fd0418a7b64c44254b9041e4685388322103198502f42854d417f93827030a110f1d41c69c22c857829e419e517d64986ab50a30'
|| 'a67ca4d9b8db96c2aba74f7fc6d2b3eeba2b5d0fd17d538f8047c023e011f0087804a6180135c5fcdaec36f0f3b493bef478a3beec1c9bb41e279792d670d25c8e5e2d297130e1c02041f8745d502e2e89648c21661c8482c66415518ba743be90c42d13'
|| '1cb0f1095589d8ade48eaeea9e4e96265ccc4cf0efe0be828ff0c28874da282652281762b2d2159c48e4a19d463e339b5214a2053226be99c390e1a5b38503288476456dc1a7888c3ec6a6214a91ab359c62b4cbb28c202831d24114aa2ccf34adc7a5c2'
|| '98a330809f698b311acb8a998be44af2208fb99d5f14e2216343d05eb20d31699055a8033296e0802bd886a1658d06e5a5f05f83da5dd4ec8afe78d82fe6b7c85f1e018f8047c023e011f0086c5208a84d4a9ab514e6b9cfe5789f57bfe446b6c90579da'
|| 'aa2b9c9469389e0c72704e1de58573aab559c1d1ad509559133317d4a9c0dc4e3373276ba5f2e599531e81f734ca53b9d10802e6b61ccc5cc8c1dc0e893bf52d2966fdf8238f54507db2db699c7292c27fa8258edeaa94c389973c141777c72195300a71'
|| '4eda714a51ea8c220e8cb12555dd65e14246d63add368f4c9c2411112b1abd989998b94831f3f2b864887c13124b0d220998999899f42859c7d47036ae978305cd59bd57575fb8c330cb5b00f9cb23b0f923e035f00878043c025b1202cb1d82cd4da9ef'
|| '7cfe534f906dccb749e3377916e75ac149a38c727cb21debdcada4171c538643ba521e1c5902597860428450dc2421893b545e99c4f56d138a8a5be1d3f1ba121ca482c78a87a5b13e533b6e57148fc620a69c30dae95b6d5d1fcd1a37b8ebacbb8c4df2'
|| '9ab30e7e1a039f9ce4b4541cbcf11a685ad9a9937a72fa6c0c1c7cada885cff72d97d1b4ad670dcf59b0408ea7c763b3c6bceab45262adab63acdcaa18481af9050fe97f72ca810308ceba606520bf02398cb3c5a979add64d36086e192e9b73defc5fef'
|| '59f4b1b3cef29fed0b64fdc323e011f00878043c029b16026ad312a723cd9a43382eee157bec795f572df8719ed617131c2505e792e19832139caf0cd4f1992652d391455de94d1c1f093bb46aba933f3674707ec6a63b7169dba14ede44a1d4eb94ad90'
|| '6554281438b7228e24916beb22f9689b191d0d16f9133c7ae25fa8348ba33ccf15eaafe6904a9ed0d8e6e210b2231cad3260cd491c55296738a55633e54c549bd63369bf527f329ad1db9b048169481de94ba8ad99e410313349bf924f935c22bb50a78a'
|| 'd457c0c8c2214db5a6c786060706c99d71f8be37fd79af8f7dace8af53d7871e018f8047c023e011f0086c3a088cf503361da9d65292ed7b0e5bf6dc67cebada50fa6b973513a204879b70a294a52ccbe0d8b41931c38b12170ba767ed1c793a9cb0b5c9'
|| 'e2948dc8229d83da79f0c9e0e24abd3689c3b82ab54bd012c7aa760ac841c636c11924212a64903c4299f457c880886394c133553a13519133fe1d6fb30d0e49d98ae3c6ccc4dca6e5b5457790942fcf438499f1c46ddbece1d402212613e08bbb0eb8a9'
|| 'e0f5a1787dee384958ae557988532c79289300635a04ab3d54219125462863289888536a9929514c4dadadebe9baa6d1e57ecdfd5072350e3ec323f03447c0abef11f0087804362104366ba7b41f8ec6aedbda3f053a3dc1e5cd9f709ea6cae564a09538'
|| '2a611010338f0bf70a274c9c51376e9d35655ab05eb5e50abe6b6abda25c7814e4e409a6286af36138c9482cbfa158e19c2a72e8dc21ae55493297d7182f12e0c4103e24830a3c24d424bca53f2afef1d478edc4c1937ca3a4b62e4e9ee1b6534c39c549'
|| '2c45eb41d3a9f849c0180ea2b36a8bb43c97998979052d2f1813e151412df232f8ca29d2316b57d7ea9e6525fae6dc3bef5c8a227f7b043c021e018f8047c023b00923b04687661396bd10adbfbf3f7bed2e7bfda556e1afd8b4fe1772b1cbe266e1988a'
|| '935354724cf0e1e04a39923ca1221f0fe6b6c3432450082173cc2d758570d658386fa80e27492a88f7e41057c4e2b48190c2c926133270eb229483c60e75ca252d71542aea3838524204e7d131da294312e6903bb304d91955353922caad258b98c34920'
|| 'e452cecac774144c722bad51d539662e1c4b714aa53a246f7f22473e44802e8e2c53416800ace0823a87d091b46166ca6c4e5a690e4a4a098ff5210b5d566ddfee5734a5a2df55cb992120323bf5c489d55a1727e32959b281a18134ce9be4fed608d577'
|| '8e3af36bf732fb535240e66f8f8047c023e011f0086cd208acb763b1296877c61987c6afdc63afbb2b913b49bb6cd0284be5282497a58523b93e328a33d621e123cea93853e20c09655956387af2795b1ca5a20e73f1db4dc96366387b5c3875c287b91d'
|| 'a7d12b7370a4ec0a9236c2539cbf1c65524dfa937c21e90387c18513867a2e4927ff7c2fed2120696d5c600c1938705aa9e53215e5ab3d2c7284a890bbe8133222b3d02bcd524e9c83f72c39eb462e4e1d0e34858acff30a6c90c6b37d4b9fedd8ea4f66'
|| '2ee467660a8280eaf5266983f1569a1637ebaebcf5d64f3422f35dd75db984f6dedbff9f9b5687d0e77804a60801cfc623e011f0084c1d02e20b4c1db7a790d337bff83f4bfe70e3b9970d2d5b72659a34f3c030b5e2462191c2c922393832b4baba0e79'
|| '6d2292f3b90e315a0a91788063c8d98c4848f250473e418bb329c4cca4e1f449bc135a3873e2600975e2120a8993a989c8a09dc2c96741c85020a39902a32840a8890bc74d2b455a2938da164485c358a96847935cd1638fc93121abd13accbcca09a405'
|| '774b806794c6c6a9e857641512275c7493dc90025adf2b30f267f0db5c041fa12285d3592e222b3f98910b9c2497998999294f3312999c36143351ac55f6e8c8d0ef1a3dd1cd2f7addcb17b13f2515b83c79043c021e018f8047609347a0e3ab6cf282ae'
|| 'ad809ffcd84167d8acb5308d9baebb5645330ba2c281215c705268ac17278ed078d4c94393c28993b4c4a5bd6655f0637c2e66707338d174f8ac6d417996529a26647338af280b8c26ad154e28e14c2a2e4283bc3030453e98e3937c4a044797e1e82a71'
|| 'c8e0c8cae9a690f01122f066900289a3cce85bb302e74a48935cf20f9d700229c22cffc74e52dda11f8588622e744174f96d9948ca858ad35adb46cc422ef042198470eb77524ab488d0bf302e0648f8160240ae22c443fa174718d1956fc585cc4c1ab2'
|| 'e08953d2a1569362c5ae346dfac3c39aaedce659bbfce5b5fdfda237f9cb23e011f00878043c021e814d1f01f8059bbe904f46c2ed9eb7fb3de5507faf3e3cf46096a64eade2743962b06b9345198d49b7e3b4d2c5ccc4cc70a06c4138bc6c9f5ec28b52'
|| '700cd9a5045f08a79d0487134e27539186bb54a41d9c540787d3c251cd3338ab08254d705a9d4dc0cb9182f32a4ea784f03249f889e329f5844f80c350334ac5ff284051c13b0ab4191a5cb45d7f7fbfa209ae5defbd37d3811e8612a93879cc4c4a4e5b'
|| '41cc883bc80b823a24976538a4881421e2561c51ad48b3828839c18386e819d5871b5da8b6cef792279a516e73796b287830a333c498db21a26b75b33214962a1454abd4601a7e6278f0c2e7bc74af2b0e3cef74ffd97ead10f4953c024f2902be738f80'
|| '47c023b01c81099d99e53536b3c841fbec18278decd22834176759da9a487c71bac62f5bdd2912674e481c34f974d28d840000100049444154e49ec1b9cce15cda2c85ef88c3383897e248b69d4726f94daba4156564f0f97d6cbe06e29296d0c0195520'
|| '4d3909c92928e70951169384ca823f78330e26d111b91427aa59460a4eaec6a9aa4d63aab71233be1ea3b973e73a7148a115c4b745a6e822914e28712129758848be84825171528a3c6626c96766c2e9a575b9952ab4ae57bdd56265b46266d220c2a509'
|| '52221c7bbb3127a763f33bf11863d0022e8d24cda3aedaaf9eb3c72e67cd39e7ccc798e5570b9d5a3ef40878043c021e018f8047605347002ed2a62ee293930fce88fbc47bdeb684957b10a79a293b71b526e3211074888adf50b2fcc092da97cb7271c2'
|| '8a7c71c4b224b659925af1d014fc34100efc329bc44d97c42d87d3507cc5cfb22c85bb94c499cd53eb6c0eca0821a81da21ea5490c6a3a38b839c866699283078238435d0b970d07ad385d85939ac74d4ae23a59f8d94a74c2496b96b406a77755467052'
|| '3ab9927064e1eec1bf6bfb918890c509a884c08b3ad4d61827a5a82c0e69a75c4221711a354e4cd9910bb49ebccf0eb34942cd2bfc6966743a5a97b91d676e87a3d924328ca59c1c296d488781e86053cb7f6ad14e0f77eafbd023e011f00878043c021e'
|| '81cd0701f1c6361f69d752d2bebe990ede5d4e645dc7bfec280a87aae0a2dafe19e2760c11497d2164e2b6e2ece0733a139cb16b0ddbff31b6754844239f28a9c67ff798fce0e95dc1c77b42774289e363223b727459358ea9a9f8c49a4efa2b2a3979d6'
|| 'f4f013db4e2b7de219d3cb1f7fc6f4d227b69b51fe9feda68587ccea35ffbd4d4f707859b54eaeaa646eb7b127564d32b7aae3cfa1ed177b22f795adaafaf0eed07ea62bcc8fa805d9e1b5c01ede5db19f99d6a53fd1dbc59faa46eeb8adb7ebbe8fd670'
|| 'd99c1de3737d002750694d0ef5e1b493421ea2cb6fc148dc404605e52445a4515f2a8833d809b32c65a52d4b7add6918e7c8b1625c8edbac98b9c05b7832b304cbd34562f421f2893c424a3325495238ac39c67be6ae6447abf9c023e011781a20e055f4'
|| '087804b61c04da9ec796a3cf724d14a5646de64831bc142e9c16760e279e963442579c36c26f2d5c3487761d221277cb314e34f105b8883be7d866bf7b86eb3beb83afdfeedbf7fff4ecb3eefdc95967dd75c3e9dffdd5655ffece2b9e3ded8cad67a833'
|| '9f5353df9cb66df38c67ee989dfebc3efac62e7dfcf5db2efcc259b75ef0bff36ebef073dfbeeda22f7eebd60bfff79b37ffe8f3fff7d38bbf3c6ff76d9e77c6b39f999dbaed76dd5fdf66dbea37b69d55fffa73baf2d39ef7acdaa93bf704a7dc7ef957'
|| 'be71f74d677efd0f377efbd43ffc64de69ef7acd765f7feb2bb6fdc6cf2e3ff55b6fdc6397efeef1ace75c70c1595f5b0ce127bd339caa96829293d3d104f10c5e1dc3d9cc705a2a7f073577820f93225dfc6788811315716626028629da71608abf535a'
|| '2e574c9e244ceb71a9306476ac2113e7794ef233011c0f135e2356e2caccc4cc451e86018383635a276345c509b6cb2de4e4c2c1764474df238f30027f7b043c021e018f8047c023b09921a0363379d75e5ccd4e8761e18c5a1277459abac2d9826743cb'
|| '3d17389ed421547170c0c4076a870e3944699a9261656fbdb53f1bfd54de2e284a89ce3cb37fe4d605678e5c75d5598d5bcf39a775d559673516202dc470bd46abad169c75d6c7d22bbffffde11ffff0abf536fdb07ee595df1fbefc9caf2f5bb0e0b4a5'
|| '686bd148fa2a48fa16421ef5f77fac71ce39fd2d89af89aadd3d541f6a1458c8e9a8308533d86e067ddb11a00227559c3c0727b56318e230420e525a17ce7a5157b1ce08be609158b74762adb29cb5bb1923837093fe24ec50e18c7612ab845a3331b888'
|| '3ec9fafdcc7515ce3ee911f00878043c021e018fc0c64400dbf9c6ec6ee3f455ad469ca5594004ef6a922e99e1d0ac42f2595fa8d34c1ca252a9e42a95b238869deccd266438c52fd8e579163a501445244ea908df7136252e247a7648d242682b014928'
|| 'ed3ae5ac58834a45e13a3e8c2b2be7e0eb332fe7c0cc455fcb3310913e114c788b1e4252c16865fb0606c4e796a4278f8047c023b066047c0d8f8047609341608b744a6997eedc18538fe3183ecdf8be24334f30080249bb8c99097cc8da8cb2340dfafb'
|| '6f311334da64b3ddfcf9bad54acaf8fcaeb32c2371e09899c4c9d45a935c004982e5d4494b28752494420985c891ad98ca7afdc9a5ae4a57cae4d6eaa457fa1662e6c269655e39145d84accda39678df52d99347c023e011f00878043c029b1502e2816d'
|| '5602af8db0b377dd3555c42370a018547cb6eeb41b9b66865b641907aaaa4d9d4a08e5b454ea8a23c7cc364e9a7cc71d97b6bd38946f067721e25d0303ea2f7ff953d9e6b916875432a14fe1dcc9cf124447c913eae44b28f942e2ec493bf93c2e712943'
|| 'dc72a086a4cdbad28c6a6fa29496ffe51606a0cd45fa5b95da25933f9552e264b3b5142e6e85d1e4b57da947c023e011f00878043c029b2202f0c63645b1d65b264eb298e1ac144ee964dcc4c95a51bedc3f5a9e55894a541f1ee12c87cbb33c77f38a34'
|| '9b2daa542a2ca79e1d7de158aee4ac4b7e87443b894b284ea2d49534f014e70f27c756299baf0e9634585b9a46c2879c9dfc2716d2bfd0446c45b63ccf49eab022570a9ae31f8d4fc4c0e77b043c021e81f542c037f6087804a60a812dd529c567eac2e9'
|| '99d44111478be113ad202a4e108b7ce622de6cd569c6cc69f8609d5173ebe94c9bd955eaeb63638c9c9272e764b470e0a05f1886c4cc058da71633af942d0ea06488739a59396296d4ba118f046c7357d89fc83311adca9d99579257646166b2b92572a4'
|| '57adefd31e018f8047c023e011f0086c1e08144ec1e621ea9392d219a32c4e06dd9a5a31b79d1ce676486d3f6979b32008a8d16870600213d7077979c16614894ca8b33453cc4cc0a438551407559c4ce6152a751c43c2c5cc3496900547bf7d22593882'
|| '41b07e0e601f91754e13d3a4362832d1e825f28c46a91397b053472b0d5e3d9d2a3ef40878043c021e018f8047603342009bf86624ed3a8a2a4e8b3860120a0b716424947427de494b9ec485a44c297c1376f0549983ae92deecf07ae8b1c7d8b2d50ede'
|| 'b6e826bf9115dd707a5a38a712173d3ba1c485242d249fc6252d2469690787162c9d95f4ba128f8c305e1c56c2b3d387c829246905fc251cdb8fa485a44cf2258c4afea7a482c5964afdfdfd4afea1e1fcf9f3c379f3ee0c601ff2d39ce5b4a5eafd54ea'
|| '3516f3d34fbf76834f3019d3b1faae9a1e5bb625c5e7cf9fafe7cd9b176c493a795d363c02f3eebc33907929b68375510b6d09736625a760c3c3b8f17a3041605badb83829150746487aef849d380651a2054919cbbf702a52783847e2c44551c4ad564b'
|| '95027848c8de9cee72571767592a9fef8bd3c542476612478e46afb1188c662d0f3ace3c3317edc549456102e73446b8ceb74b6b0e079b19331763d4618474119550a8488c3e3a724ad821a9232472e679067b1e1cadbdf182830f3e38d87bef7dbbf77c'
|| 'fdec9ef77ffc98be7beeb92794de2163e134b53777bcd82073fe7ca7fbbf39bfd6df3faf72d8a9f3cb879d7a6a59e2479c726ef54b5f9adf73e79daed89c3a6d3b219a923863071e7848b7d497f464d46927a1d4bbeaaa3b2bfdfddfac9d827efae7cdab'
|| '48782afa97854ccad78684d797bffcbdaea3bf34afe7e083bf54e87af6d9b79484c72db7dc6264911419252e75d786e74475a4bd2cb6fdfdf3c3c3fbe7cdb8fc96fbf7bce086d35f7ffc6997befb1b3f3cfd033bedfdbef7edf8d2d9efdffea56f7bff73'
|| 'ff7dcebb767af93bdefcde4f7e76ef73aebd73a7f3aefd1530ea872d4cc47dedf305ebd99fe8af1d72fae991c872309c0709fbcf3ebb346fde5515e124b24ab821483038e5dc73abfddffc664dec66cf7d0e98d1dfdfb625e957e282bf90f4df0925fe64'
|| '49fa129be83fedecde777ef8d3cf3eefda3bf7fec1955fdbf7b8af5f34e787d75df9c1ff3deb9a773d6befd9efdeed351f7cc70bfefd03fb3d7befd9affada59d7ecfcbd2b6eef12d9faf1c2f064fb94faa2c711479c527df1bfef37e3f92f7dc7f4838f'
|| 'fe52cfdefb1ed8fdbcd7be7fbae83356c776fac98dadccbf4e3be1257d167a02d322ec3fbb54cc43cc0ba927e51b8b66cf3eac7cd42967ce3cf387d73f4bfa162cc692c82b699485fda79fdefd643096b6a2c73e6f3fa857c647d69b83fafb4bfdb05db1'
|| '6b99cbdfc45a24752623e95fd68efed3cfebfef2f7bed725bc640d40fef2398678b1d64938192f29832e5ac6640539d5894bb98c89c87c14d69a234e39a58afac57a2a655349222b78eb4e283627fdf5c31e4ec74b587bce9f5d92b5127596eb3a95324c'
|| 'c40bfdb1ac3312cebff1ce9e6f9fffe3e7eefcf2b7bff4d92f7ffbeb9ef5b2b71d70c429e7bde382af5df0fe6f5d7ac17f7ee19c1b661f77ea85fb9ff88d8bfffdbd9f3cf1f9fd5ffdd18c5b6e719bdd5f0aea60b15181ee74baa1c35b6fbd555be72a5a'
|| 'abc291eaf427ce8bc4251492b883e329218dfa46120849be9094e5794ee54a2579f19b3f184b7a73a2ae24c9e14ecabf72cf456771de844437d14bc2c9f4d11a5fd8990b27568dfae468e39acd46b121d364d724658f371f31d6923860c5892b33a40449'
|| '136696605c42dfc5096f27ec5442da39e686aed536fa18edbce73e3dc341edbdf53838e1d7f73c7ad2fffee0d6a35eb8df270edbee15ef397c47d0f7afbfe7888b6ff9d0e1fb7ee084c3bf77e589475c70d135c79c7dc34f8eb9e2d24b8fbae2f25f1d7d'
|| 'ee4db71c75c595371dfded4b2e39e6cc8bbe7df85e6f3ef8b067eefdb6c3767af5bb0fdb76ef030edb76af771eb6f3ab0e3efc8bdf3de3885ffdf9f14fcdffc9b53b76f41e1b9e7eedb551ffa9f3a7edf9ba03ffebd92f7de7e13bbfeac0c35ff09a0f1c'
|| 'fe8e8f7fe1335fbb60fe91e7dff2f3a3be73c58f8f3cef87b71df5bd2b6e3af2fb975efabe7b1faccf1ccb63b2f882050bd4b9975efdc19fdd76d77137fdf60f27ddbdf08993befabdef1c7fc237161cffff8efec6f1671c71eaf1a79dfd85e3fffbd8af'
|| '1ffd9e8f1cfdb6fed3ceee9d8cdf446577de7967f0fe8f1d31fd5b17dcf2caf3aebbe8a3d7dff6cbfea184be1854677d5995a67dc9855d5fb161edff38eafdbf526dbb33c2eaacd3b934f31b77fcf16fa77dedb4ef7ee9f8934f3de9a29bfe7ce0315ffc'
|| 'feb3e57475a27e26cb97cdeaf3ff77e18b2fbaf1b6c37f71c73d47dd74c93d475d78cb8d87dffc839f7fe647375e73f845dfbde5c8ef5d76d5519f38e95b87edf1ba777fe4039f3ee10593f15bd7b2dfdcf3e8d6dffeda7907ceffd16dc75d78e1e5c7d6'
|| 'f39e63affcd5c70effefe3e61db6e35eeffacc77af9e73f851a72c38f2b8af2d38f2052f7fc707cf3cf35a99534fbabb53cebda1fa7fe7dcf4fcef2eb8e483e7ffe8bab97f5cb8e80b516dbb2f577bb7ff7250dafa4bcb46f80be79c7fcd3783dab6ff37'
|| '9896fecf86d34faf4ddffeebe75f7afd57bff4a5333f77fe790b3e7efb85b7bc581cdb27dd391a04b5d2f68e7b3e59a94d3bf1d69f2e9c5b4fba4ecab3e884e34fbffcd873ae997df4915fb9e898134f5d70cc495f9d7ff40faefacd61279e7aceae98f3'
|| '132f14e0292f0d9fee3fed45175ef7bbcf1cfdd5f38ffec1b57f3c66fe2d071e73f817ce81fd5f7cec8f7e78d3b1df5c70f1b117de0e0ddb29000010004944415474dd31d72db8e598eb2efef13bffb67871379a6eb4bbd5d7c3e568eb37a654f9cc67ff'
|| 'ef8a639effca038fdae5951f3c72f7fff8f0913becfdfe23bf7fedec23767ec57b8f98fbf58b8fbae8473ff9f8c29b6edf664dc2c9fc39e0a0635e72fe35effc9f4f7dee07472f6b04c75f7cf135c75d77e99547fffab6bf1f75eebc6b8efec135371e7b'
|| 'ce15371c7fce65571dfdd9d3ce7ba5d8fb447c6fbdf5c168c1f53f7eed79672f38f6eceffef8b88b7f74f5b1575df3d3a38f3bf5e2cf3cfbe5eff9f48e7bbdfbd3cf7ac9bb3fbdd35e730e7beedeeffcf4278ffdc67e9ffffa8fb69e6c7caefbe99f5e7f'
|| 'd18d771f7ec9cd7f3aea9cabde7ee4053fbeff88f36ebaefc867bcf47d477de7caeb8efbc7a3cd136efcf1cf8fbfe692db0fbee3dec79f3d916ceb9a2f2f791f39fc0bff71cc97cf3df2f9af3ef0a863be76f1518b07d2a3afbdf6dea32ef8c92d477ef1'
|| '7bdf3ef2a605bf3eeac21b6f3aea87575d7fc46127cddb7b5d6d7b5d643cf9e49383f9d79fbfc7715ffdd187fb3ff7f5ff3de59b677f5585d34eabf66c7fba296ffb7fd7fef8ce6ffee3e1e1afe4a6eb0be5eeadbedcb3cd8ea75853f9f26f7effc0172e'
|| 'bdeea613cfb9f61beffffcb72eddedcbdfbba26b5dfa7f2adba8a7b2f30dd5f7dd7737e564b01c8661f13b4a665eee9c32f36add62f2ac94d74977c266b349bdbddd71ff9cdd92952a6e06893d0f3e3833261c61e65cf4b1f004c5195d5bd1359c526927'
|| '6dc0a3704e8d313a4e93dadaf218afdee0c000dee49c7c1274c277221aafadc8d321d147e2524fb36a3cbaedb64fea6f9f4abbf5a557fdc79b4a3aaceccf61f721b12b7ffcb777ffe398a1c4f407d5992765a6eb245399796283a293fef6c860ff038f2c'
|| '3b21e6ca61aa32fd33b12e1f999bda1179d875781ef47e2637d30eb9f39ebf1fb7a4eefa55d43737d7b5b9e5eeede7863db3e652a5afdf54a71f67cad30ec9b2f2acf164bee3ba5f47975c7a79efb226ff8f2ecd98cba5beb94d559d7bcf038ff63fba2c'
|| '393ce8dafab03cea3edceaaec35575e6e199ae7db2d4dbbb07ade575efbda49b897bcfc048764854ebfb2497bb3feec2ee234dd4775c589971ac2af51d636a338e49293cf60ff7defffe4be65fb04d7f7ffb546f2dbba0830f9e177cf6ab3fdaedaebb1f'
|| '3c7c59d37d31a8cd3cd19ada4783eaf4ffc87479f7d8eaedada94c0f2a3d7dd59ead7a2d57faeab19e1596a7ef1c55b779594cd577f66df5acff31d5199fbff8ea9f9c76c52f7ff0be75714cbf7cd34deac2f957efe582dae1dd7ddb7d0663711407d38e'
|| 'a560da7114f61c634dd751b18b0effd9af7e7b7233519ff9e36fefde7d6d757c32f5f678f14b66f46d35ebdd8d8c3f4541d7a7c9747dbcde5227fef4977f38b9da3b6b6e57ef334e8abab63d41977a4f486d78fc7057f8a4d6f4d9f3e7eb830f9e5739f7'
|| '7b17edde48c32f4695ad8e2f756dfd09676ab3e33c7a55230b5ed0ccc2ed5cd43d23e3f2d64179dad6d59e6db675bab6539c877b2e1eca0ea8f5cd3a24284f3f7259cc9f3bfbea3b0ebce1863f549f8c8e98fbeed5af7973afa3e8c0461a7cdcea9e4fe6'
|| '5cfd1f32b5ff0eca338fa7a8f7c4ae9e6d8fd7a5ad8ea752df095179c649172df8f19e879e714638593fdf3afb9b5bfde4a65fbeb265d589a5eacc1382aee9270c36ec09d7def8b3b939958f2875cf3ccc843d8707e5be23c9548f6825f48ed7bdfa8deb'
|| 'b5ae4d26cf78657b6e4b2dcbd59793a91c08bb3abedcb5f549581f4e6adaea4918df936a7d3b9c84793b37a84c3fc6947a3e1205d3668cc7676cde115ffe7ef4d73f3ff82a0e2a475c73c36d733357fa9f56167d2ae6f291acbb8f32d1cc23a3da5687ab'
|| 'f2f44f0d8cd061e75d74e57e3ffce14dd1581e63e3b366d58220a8bdbcdc3de310154dfb94a94dff743d0d0fbdecaa5b4f52e1f4932b7dcf3839ead9a6dfd4a6cde5a0e7a4db7ff9bb775e7ac915db81c7ea9b2d32e7cc9993774ddb6a5fa7ca27a55c39'
|| 'b1dcbdcd89616dc6496ca69f68c2692759d3737858ddea7f8663fa940abb3ed8d53ded1968366537f60bbeecbceb7a7e72f3ed6f7441f70922b3294d3f5e57667c2aa1d2e1a9aa1e55eeddee1853ddfa68941f554fcda76efbd96ffefddc73ef284d9910'
|| '93309affd3dfcebcfa97ff383837b52f5e72d58d9f6bbaf0134175c65b5b547ec560ddeda24cf733479a6a565499b99589bab76a25ea19c38d7c670abbf72a75cd3ca069c383effcedbd9ffdfeb9177fe5fc1f5ebc7f7fffbcf53a409a44d40d52f4a416'
|| 'b00d22c10660ba749b11a799e1afd895b863f15b295d24d8118160a8245711224d2e47d21198109c5b1a1a1a1e7782a1d2a67eb33894d0cb892e828190389b426b125eda4a3b09c18346db5aa554b6a6b69396d7893406097518b4fc16fecb13e3444486'
|| 'b1d99216d984329bab5d162e5c89dfd8ba1b2aae9838671d24b98aa2726f1467bada4cb83bc5915ea56b46571075d774d857235d1ba572c59972d5547aab1cd4aa56956ad685d5b0dc5b1d1cc9bba2f2ccee5acf36dd1c75775b55e966d3d59de4a656aa'
|| 'f6d65aa9eb513aa88ca74b35a62ce35a9354a9a4cb3d35676a35382bb5968bba621774b55c58cbd15758edab19c814bb70e7eb6ef8e96be75fff8b69e3f15b35efd65baf555d7dd32ba9d5e58cc3a891a928e32882635a502b0f8b74a97bab72b936ad9a'
|| '73a5f49ad7dcbad66bcc3efb1c54fad9c21bf6bcff5f4f1c93b8eac1bd337678a9d5b5ad9bb9092137e70a3e481091d586d22ca7c17a83c844542af750e642b25ce2c4056ad9481e255cde1e2aef375ca793aff8e58f4efcc2e9f3d7fa4458f4eeba6f5b'
|| '876ea3466ccbe05b6da45c83ae5d2ec07804dddd1cf5d45257aac1b9c19eb97557664b116c91a5ed54526cc9d45bb6dc356d56c5ea4aa5654dd99a4a57c3eaae8430ae792872554957aa1a3b798933bdb6fdcf8643fa97efde3cfda77ff9c38143b1fb7c'
|| 'a967c69b1ace6cdf00d0aad4ad38ac7054e9251d56c8a980cab53e5ab46429e55832852cf2a66dbd1dc514aa1c6f5e838decb54b86b2e33e3bef9b1fbdfe170bd7caa63ab2ea2850c30d1b556bd3c2b0dc1d661c44a90ba35c954be5daf472e2a232e649'
|| '39cdc3b229f561ee7497efbef4cf41a7fd7861ce41897439d4617794995219e3559e36eb596538d8954c55ca23319761bb95e1545574d85541f5eea86b86198fd786ca5bb8cb2e9c59363aa8054e95cba92e55cabd33ab7030aa4ed730874a05a56caa19'
|| 'a9aab30693606269c40697fee5af4e879136a5ae7254e929376292f5a052aacdacc436aaaaa8a78ab95a96f959eaeaab445197191e4e56de2cc774a1f50c4e1d475697aaa90acaf55c55aad3b6ad52a9b78ba39eee7aaabbc3caf4eea8d2d71d967a6a56'
|| '8591b5acc6b0583daa4b151554aa56972b1454abcd2ca84ad8ddb74d35cda3729c7354aaf6461c94a36692ebd519ac5f4eab15bb72174c54954a2aac54c25a6f35b14135a84cab72a9b71676cdac2e1e4aaa14d6aa890bca9932c1e2f5eb72ad5abff713'
|| 'c76fffbd79171d8197a7e3125d794d66aab39ca929bce863de85d4d3b735918e288c3027ada22476c4aa4c26eca220eae68ccb3ae7722955d51d54a9e7f5583b8fbcea17bf9e2d3f0f5b2b0136814a931bce2620e0ba88b00b1a2985b161b6cc4ccc6dc2'
|| '845de9d3afa45175f90d1714715bd441a4b85d6e89ada346bdc1c81042b079dd16ae0ae312a93b8ea83871e26c4ade642418196348a9b6a948bb344d7363827cb2766b2a5341c202adb36e39a6a3228e69ba7a74d53a92162a6a5ae78a70233fe4efc096'
|| 'a2c84651192f314449e6a8bb671a9ca52e8a63229cc090750a761540b290942e13a90021d24140acb1cf20edc81036084ad1bed9ca8929a430ac60315254867390268eaab59ab67936c1223d2bad684acba59a4b524b9603ca29a0a0542dc2569ca3cf08'
|| 'fc34d51b2d0a8372f5b1c583079c3eefbc97629c19c2adf14e807150864c2a240a2a94c2194c2127614f5151173953a1c42a1a6ec48cee269073f56e5ef9d60f772d0de90dcef49c8a0de1add59e6dfa869aae588c4957887409186ac26c24bc7c908942'
|| 'aa75219f99d23ca3e17a03b24024e86a95a19c4b64ca7d064ec78e190587fe60fea55ffcf219176c4b4fe232a1299910e31484c4a6444e87e4a0b755e04f8a5a99a51cbad75bcc2aacaa27c17aadab767575bb0c7d2d1b69900ab0f994db1887a51e52c0'
|| 'da6940cc20c5a40363ca0db35672c8e7dafbbf73f9b39bade473368c3e57ee99f1ea7a4e86c312656ca06740a9656a2409e54cb0194bcb860668eb59f87a8c1e329b112b454b874668a89961dc4b041bd03aa8ee3438981d7be267bf72d89d7f79648da7'
|| '7a347a59c5706542dd6826d48c336ab652aa7475533d4e30e686c49631e8c89b26b625e920ed6e41b25106e30495daf4dc299547d55ecbb0210e6b94b800e3a609ce1005955ee81a913255b22a228caf5e36b86c1c4e1b36cb6a4c69a52083811dc73402'
|| '3ceb714ab986ac56017f035244acd96885c1a6092f66768ded7486f96003194b0c9e295568a49110e663c1b301bb752a20827f5b07be2e0cb3993377b4133285efe6b4ca1397930a4ad4cc1c8d608c1ad6912ad5209ba624573482852e86374aac38ac46'
|| '6e427e28d03a50193185952ac1e9a49c34c6d4d0a281416aa6399560e7719a5196e52e08c3497981dd93be55adcb6598c761a5e62cec7d7064844addbd3408fbcb58d308c0aa4d9f4139ec824cc40658ea6078cae5182bf84b5ff79e9d7ff787074efbdb'
|| '3f177fdcd4a66f43704639e826ab238a9da132e6c392816514636e10ae143819ac49409b5a78a768b62ce6ac26863d5350251576052aeadabd91ebe36fb8ee960f6d2e27a60aba6d71f7c0c0b35d6e33678c2974c3860b8760227bb2a49c45790e720515'
|| '8d461fcced75cf183d9ab3f905cab0d35a7ecfed88990b1db32c2bc2c9b461e6a2bee0c8cccbabdadc31a5e9f2f4ba466c92144c657c9e0c0f662ee4625e11423f321b60f15a1bb922386a366e6558e629308a94756488a9890d3bd2864ad85c022c7456'
|| '1659e0c6ce91c4e3568bf2342186fd69d1c511854a1363d35096a81295509e5188b6299c48c56897c42a92b7245afd3a6bdec1595db75ca854d1bf568a14f85a9c2ac2a32303de9a55d1b7435e14451c84d5e73ef2d89237edf5ef1fd806e3c0b486cb5a'
|| 'c71974536184853b2553e92e16427cd627a1d41a2215918eba5db5dae7d6c04e6c905ff7c163a70f8cb8b98d169f8bd3a1978dc4548273cb0447b42038824946d8b888822822364c0e5834e3266983794b1985e50079969a718bacd2c851d4cc190dca5c'
|| '4f740f9bda81175c71e3fffeefb7e6cb67455a9b2bcdd2c892c5869b106942ffaea08c1c39cd204319a6429c401ac7eae49301ccda307e127546c03c2a57f272a5dbe18500729480735ee897584b3a8060da925390c9e59cd5125e137bf939c3095fbd60'
|| '37cbdd5fb041e9bf72adb7a230300ebcacd86f146033b66442430c3d2d03631864a916d0b2c1451427c3148696ac6b51502ec1b1a8d150232e42042aa7706610f61ef991838ff8fc9df72e9ab52679a4fcf0430f452f395bb6459f6139a2047325027f83'
|| '386b45f566830861774f8fcbf2c40651c949db89284eb17bebd0590e5d03274a395ed012384f39451494ba31ae1a58023715528a71cc327684393711bfab0ea37100001000494441540d976f61573991228a2a65ea9ede47826b1df60db160817941c439'
|| 'fe6ba2d6e492ecbbefbe54a9042e772905a1a63c4fa9bbaf17f110639750883914942238a919e6696847e211b590164ec81487078e0d861b634381a252778d2c42cb84711f21321ace7e4e1c182a9542ca6d629bcdc91db85c674eb45e3a30400af6c6a1'
|| 'a20cf0976a55eaeeed6aeb0bbb26955b155a47537c690e0deccbd45b7597029fa85aa156daa236de8e1ce6416a73a42d95ab259764b256c7d0788a05013be79cdae595efda35e5ae79966b6f0f4bd3bad22ce44c95c8ea889a9925058c05ef48e682b264'
|| 'b0060ac93eae9422729a300044b065ab02e8a2302601e5aa64725dde292573e8253fbdfdc043fa4fefa64dfc82369bb884eb205e5fdf038cdd8ed1947338000861e4f204b145118c0ef9300664746e45982524794292abc442115118f430d08e0837d29b'
|| 'dbed30b7b0e0392b9b183105704c44a7200ae110b5b511cd8424254e12b3c067b158ba82b23426c6ea648c216d94ca8240aaae0755894d9b07a36319a751b80b9491558c854cc4f13a917c2166266626d14768e6aebb326de4ab8c8d2408224eb0a83194'
|| '2955b0903463aad5ba0ad9526cae729aa7b0b004614810b6c82f0521d6f8086625e66a49361059187518906cc28d0616490c9c0923b272ae00de78b760d234fe85ce5fb0dd76d482631661e3b170820d33a5380d09b4a1c84414e3e8969929447903271b'
|| '8dc4eabe19dbbdbea16837f90782e3335e919b134407af661253b95cc6bb49fbe544431785f174982bed7796d465add8d21aaed7cef964f5a1bf3f3adbbad227a3caf45e5daab1092bd8ece08000af0e6ea48011063ccf1d89af41d8300cf292421f4761'
|| '6828c3e6a20c930e141c9811525a63835464821293ae941a4dfbf60b2eb8fc43a79d7dd91aff01d6f0ce8f004d15a8005e191178283c2d599ba19f04a12decd3688c276bc7da385498f2db984835934c0973c6c0375b758a307605b0cac0b1ca0a59c4f6'
|| '8d3169334e8b229ae0927fe57cc18df3b6d29569ef6b656affb05c8bac23d86e4a4110d1084e8c42d8a8838d2479421a4e8db072580508ab2886177e21a36e402dbc54c5498b14c6496b83b6294ef27b88748907eb4984178bfff7e18f1f7ad82eb36703'
|| '24e13231d9285401c862f66b3837cc4c498253da3ca746a3814d36a1995b6d85978e06259867da0436a6289f9823c131abba501b5dafd7a9afaf8f04a30c1b3c6b45f23523cda9c032c7baa655801377c74a114fc6734394e536c7b4710eefb6d4c2bc1a'
|| '1a19a21c9b918c038cb0e8d259a6dc5a97e46c8a8c491ed39776317034596e39c65704593f86868648f0ac542a940353e9cb610fc49cc58185525b552739e95fb298ac53644a156ab662124748da06d80364de899cc29399a91137184eb02e853a229a18'
|| '4bc5c62a65e0f0d508760b9e094130f493519ca534827e82b0442a8c2883e234c5579e25ca28a3652ee5c0a3204b70aa4b24fa30d6178b17f704f6925b626b61a15c33532c46c1ee956ff9f82e6916fca8959ad794bba6c35d0f618b8ac2a042719a611f'
|| 'e92662458d561358244857a81537c8515eac41ccb00dac7db94d8b34e192f1513066650c5e9c09cccacf8aad39e4e777dc75c0a6fe295f41fe2df236265462686de51c113674790b478c1c3633c2403233b52f45da19321c8224449a34aa68d2b206384b'
|| '5149a32983da2d36a327163c8da5c95a71222c8e32ca24ba31c99ba0822242291e420ecb19b2089310c66c898c2659c01431451aed724b46c135ca3325f5d6955a69c24e2b00ba02d2a24fe460fda50e75f8235b86b0935c1eca02298ba3849a1d2f5ab8'
|| '700543a2e5f53664440e70721d50c24c314e27626c970ef13c63b2c0da6271b09a288709b5b0d00570ba14f21dca8923ca5d403a0cb000358951c7c205c1d723d2f88495294d70812817a7544ea750967776aa71941a4ad9a4b963ad190b548e45ac41a1'
|| '21c2d112e5d885312fc8c2ec332c601848e2b044f85cb81371e99957fe6e51300ecb95b2025366c59ae41d8d29c57c4928c0d998023fc55824453fcda4952c8b7976db3efbc08868dc4bfef4cae38b86777441f920cba528061e490aaed8108290c852bd'
|| 'a02caf93cb33d2cc383851d0272297b9226d581576516f0c12ab9472db82ce4d8a22265402e5d8eb50d794884db527e7f2fbbe75f68257ace94fa67425db6ad2a5c091c28cc8d14746847135e42860c116250a0b7e96a186a3348bdddcb928a4a9bd8c56'
|| '4a3bc52e7764b1f1942343464327bc24069a499382ae65220ea81e6759b9d6636992ebbcebeeafe952cfee3843dc579b52394d2c745344300a0b4ccb5185d23823469a5993cc2bc7448a4d812362a4554838a8248d3c8840195e82021391d62125689723'
|| 'df999030ae3aa1d29caee6b41d600d3c89589491a1147a1a9ce02570742d5ea043383d78a126e16d105f363c44c6280ab4a210c20ed2bf729ae4e264c8399beaae7289e39161acf196429c32014de86bc1cb10635e394ac83907090c95a89736f61518e3'
|| 'b0ac1200a4208a0a5922e8e9b284180e9322265933126b9cb530c9350a9828473a6015304282234b2538948c7662431212781a53224c2b55096b26cc67689ae0d2336770e24295806d055f46644c42a788201b639c18661f62ec8b39499ae1506b32da4c'
|| 'c0aec88e4c25cf13b4cca970960d7818ac1ff89e47583a282a5729b18ad25c9cd78a2b1a4dd1e3e4938901af986e881777c605ce861419b2992517a714093eb08940196236c03328194e0d4df1d5dfef541a767f348fba7735955e4eb1516840970bb600'
|| '5ad61ac27a08a428340111701f1ec68b6958a61cf31560512aeb5245915531a55983649d2a878c391c13c3b6652fc8b53154ea7a7e238bde72fd55d73c13f68e01a44df2da64055b3fb476c1094e8b30b04ef8609d446041b879344474c52d79028510c6'
|| '144329835f102a89d393a7d82d11df1c6f4bf83082ad8d59634355589c4547473219d9110939465e5b7d6a5f820901c3b448625692c3ca29840dc359253945d13a3d4a41e864f3c3e458de5e7a94b4c822991297703c923ae2402ba5a08723ad35b1d66a'
|| 'a0af4f8d577f43e65d75d515ac94e6507e6b89c5350c4352904b43a61cce84c1062d9b6a039fe3c27289960d2ec5a96540b0296ad55b45bcd118a1a8a4d13ac51a1493f048715a4038c68a9b2d62d86d8cb7635997a2300a800d466c75adf22ce50c0b9a'
|| '9c8a10da3038626469d5ca32272c29ca016450ae9553abf6b8f9ea05d356e7b82227dc7e86ce61037242861713b4b6609d91c146af157a40994298652929c3d92e2f7c6edc2f82af60b152ac594af079dcbc1d723c2f670d33346421a913ce90dd211585'
|| 'bac0a382cf82160e6fbb164335ec66d85161a0a4b06877e304c8a52995a2808ce6e5fd846189601894c8026e229571f03c52e5775cf9bb055bd32457988fe8384ef10151295bb0b3844e219923b98a2c4498990cd67ba59865b343d694de83234d980e3c'
|| '326c90291cd13c4de02826247803b0a2af142f1b3013626df270b0d216b02859f951d88cb1db2796dfaa4db4b32b1493e9a2483921828a4ccc4c0acc05eb4033553006ec5232b025c13a87139ae3042734a6584bd8daa23d8107394dc486ac0ac87248a5'
|| '4adf33972c6bbe7fce9ccf602068fccb39361c4699cd59ec56e6489ea414284d5a6b0c71de9e4f01fa330a1b6f0c39b366ffecd93082f1594a2e47c1303c3cb852d6b0c3f881982cda5a292685a7602a36036cc8b156575c7e39237be3de3278e8d13a07'
|| '711de46212ec15640da06f86179f04782823d365621869f4aa56cb9ce739a73607078c05c653f4936259b599b9e8c311639d29b9142f01934d86f3cf3d4795c292661d51965a8c3591020f438e2c1c678779992529316b625c38fcc8162d79222642053c'
|| 'c6bb0797d5ad81534c587fa49c9d3c2d785b890007696c9c0e4afce7fbfe6a8acc297acc9d4bce84a53cc9126622457289ed22548e88c991e8a611c6f812e39839cb2c2b3db55f430e3e785e70d1ad1f7de9438f2ed9afda3d53e590a189af5770ea2984'
|| '632a361b60fee5b29e42967214502960ac719a92b84e980e24f3d46609c621a620d02475087694e25455d668884e4e31590b8d54c9e8b0eb6551d7b4dd162c5c38a598d2145eed019942869b02ab7b67ef9a690a86c210474b630492892934268b981dc9'
|| 'a015c45cc431d20861924a13f6594a31e99a491ace9edd1f8e6dbb39c4ef3aeb2c036baf04046520b0520a0b155186051af38f1c63f283a8c86d2f0862142c85a8ef5041dab0d144acc8699432e56154594aeb71cdda716612183d021618128c816b13d2'
|| '9853a39d4b621562668cd90a82838c4d3ac3a4b39ca6498506a8b24a930d9a84f07ced2d3fe96ac54939cfda3a6043287448e124a19c341696049f1c436c30b280f4767751b33948b57244d59221d9e8bb2b654a70e46a300e69b34e15d4c53640066fcb'
|| 'd3bb2b5406eea121d218039bd9996f7debc7703cb6ba6a33291b548a5b1936322995fe85243e9698b9c0b152eba2917a83a272f9d5691ae2dbebd85a2bc75b438d69d870421074d2823959963aaad057c6c2682d4e84b559bee885cfdb7d89948e47f219'
|| 'f917bfbeabc2ac5fc3a4bb68f4125985885491233cf10243cde141382939b14d5cdeaadb4aa49ab6353218525acf9af57464e932aa04259ca432b9cc902d8efd03929340a502c81bc1798c283055ed38dcf7baab6fdab5bf7ffe84f3f9151fde3f8ea252'
|| '4364112a8419e721385b9b2b38eb25da658119a7ca3a67f53ba7eef9c3ddd556330d05070d6c9552826fc133cf73928d47ca98a1b7735923a84fa853d1c89a196992becd6057ce5cdb5e453f19472bb6c552cb12b32383cf8311f6e1e181c7864b2afb6b'
|| '40c93d01a77fc5294c3d6e0c3aa398145952e85b9a29d268a7891cc60ecea9058734672e977af61f097b029ae0dae7b573aaa552342b0cd09b6b73123d452e09453f09a5b9e4016f2cc9f9bf66cf9e6d256f227afd4b3e3accce3d81360856e80a2322b2'
|| 'ae6886b2d190a1872e5d7bdd75bdc8132168635ccffafb7085d89514c3bd80730f41812113034b05d23a20a50c31427156fef5e8235d6b92af5edf3e564a8fc03e2cea167393c6b9980b9bb1bdbd7d4b3f0c7b1fa74a9175d535d77633a95ea594137b67'
|| '2eda157cc511d2860980229d53abd5a27aa3fe7857adf71164b6414664ecfd81234ea92e191888645c99a56da75481c78a7112d9b3340deeb9e7de9afc0eba536b7d438671bf6dbfb7d42b95729d0a631dcb51446e9b15ea51b95ca22c4fc8e5d9e07b3f'
|| '7c50736ccdf58d27db86ba11a7ff59abd59e91661937e3848c3105294dc53c4f929842a3485186357080f2a4919702bb24a2f4014a461eb471f331655d82b767b27871698c3429c28b78adda871708229b6b52f81ac738fb25177096aa6d860693ddefb8'
|| 'f8e7ddeb2bff866aaf3614e3a7926f3fb34d738bf9938db5f8d5449285580cdfb91c9321c7f22a2493828b35cb62d196cf29729ae49ce245d507374bbc98c5a3c4d2271eb66292755fa69e84ede9d786869129d44e1129495b47cc0cd2c0c7112c1cd383'
|| 'b43179d6a9b72e6195faf22cc953c17f6cfb4eba138e2d1b1b6766c8c4c5046666d25a4b5ae5c1c8948e11adc595c459a0c8e80c2f2ff2994c640f02ecc16c710aaaa93e3c468e496700001000494441544ce508271cc0122391e749bd9136860793e6b2'
|| '01973406d3e6b2e1c6b245f58ab1cdacb16cb8b7620647963c3c148f2c1e72ad65834b1fffe73238044b6d6b6449abbeec11cdb95dca78efa2d5af5d77ed910d295db54464eae43173274a2323231462118b5be9cee54af545a837217ead66625c567c43'
|| '24d950b04915b8275986853b074f873170b01bebe22618f7d51bc89ce8564b17355e6149ef049bc2e0897d896d4af74c8cc929479481d294e3b4a25a092954365169f3f795283f7564f0f183391df9cf6464d9078c6d7d797a57f488c54b808d736ce50a'
|| '0b7315b2682216be0a2f978ee23427063fc5a55994077b5e72d3e5559ae0ea7fed6b336d748e62079af06e6f220119c54cf5ba083f61dd275bb0cb82057cef3d77eb244900b5226342e8c40467a30869f47258bf34175da7cd5826f968c12ac1c73e7672'
|| '990dbf54e960062b430e18b7ab5872580c44d182984861b6a327973597fda416f227b378e0ff6d3fa3eba3ef7fe75b3e6e93e12f542bc19d366d248a2d5858c88396459cc84216e410cc9db214b8c7d90ecb163ff67c541cf7c6991abe06e3302e0c59e6'
|| '4db3d924f9eda3d89834d05a173aa738294e70aaa7985d96c6238c50ca27a2b973f771b9c35b8c734a78094eb06f12a2d1ab522a2dff9db5524a374786ab2713316da42b690e6967c9a03b6ecb081c91809004fd28854d4b2876e62cf3d2258bf49c3973'
|| '8ac1966ae3d36d96b59235c08aae1d5abdae2b9cc84ab91cbf16f6be7a793ba731dc8c923409b32c63e1d5ceb5646d568c4bc71e454e2180beecc00fec3f88f8a832ed169de7e0d2452a30012b0db59526264d84908a4b89ea045d097d316956d6e521d1'
|| '6d6bd0999ed4f56f7bbe3c834e49d10876eb28477f96b0f0102cb820c993749a269cbb56f2f60fbc3143c194dd95b431b31455fecd9850b02519631ca415639e594b0c8dcb9588f2ac4521200a4d3e1805f9f9c38bfff5d1f7be63df0f3d7787ad3e5335'
|| 'f41995b64e09287f3860c641470522330d0f8e90c14b7a8cf9975b4596c0800d290e43e7cc2b7e71fb2f673999f453a6cdd43182da53c76c53e124603b879120d83bb52fe75c3b82e7d8384690841c0c93462f8bd0324c9399728788c266e99c9d59df51'
|| '8a50ba79dd9a8dc56a025d2c08534d461d3a59d15908262b181404d5c43115421413d561f1b1686729c1e7a0147533b21a0b145614a9b16ea4d258b9d469114538482824fd0a499ec398b175707224b5324999e448288b393363b0958b31e7247f639236'
|| '614eacad5286441e224540999899189e7d180658fc1b648ca2b83efca84d5b73674eab7ec866231f243bfc0143f50f8734f2514e863f59d5c9ec64f0d1fd4a2a7e4bc534de5256c36f29536bbfc1c7fef60645c3fb452af9cfac3e7ce31b5efc4cbce5af'
|| 'aee5adb792b236b7cc4c0aa76a444cab5f82749bcaf22794206f54ae948647d27d3ff4a193b101acde42726aa6c732ec268a428a4a01159b1116bb3c6fcf2d3dea3c3033d90c2f84ff9056e3d3834426d3e625a4f54c622c982b5553444e1183b2660c0d'
|| '607f49331b195c74a756adcfdb9145dffeaf4fbf63fe7dbfb8f09abfde71de15677cf5b3a70d2c7ae4cb814b62c2bb12761b2ce206ce460a369a1238a3704e480786943270a0adaa74f7bd2871a5f24add8e49f4f7f7abb8156b19cfb1d4a9c2dcc65530'
|| '063963024bd5aaed944f4578efbdf7ba46b3653134c040b7e7612e9b27930266cc4c98872417338bedb952259b50869fdcf3871a69f3bab0540960200426d2b4201941c9136aeb6b49b9e45ece9b5ff9dfd30fbbe8fe9b7ff0d39bcefffcafe67efc4d37'
|| 'bfe165aff84eb5e44e6836877e050972cd397848b796641d95f6b963ac1944015ec65899cac048e3a58452545ced2e5729cf712466ad731a3624ed95d2c4ac96d7cde537cbb0676bd18fcb9556630a97d71a27a214839f10212ca85d0b7cb096a962a316'
|| 'bb502ec755eded1365da5536c273a891e4ca39f91939a073458f0eeb9e902498b09608967951e6421d64bbeeba6b91a0492e9be78ce2426f84c52d3c3b5464e0012788e33499742def9b36dd6268acd89ad66d3b44d3c21e6d96538669870486d7113393'
|| '7594bf74efbd9dd4198fa2e134d341983173519f99a5da6a24b26669c6d55285974c9b367ea5d55aad5d466f2fb5d728d8c0d816d2679bc40c2cc57193a228207c015a618c631bac47bca7dabd6333694d87d931615d15c05ac0521cd2288a28b796127c'
|| '860f817916d773b6cd3bdef48abd4efee261e75dd9ffe9fd7f7ac0a1fb5f7dc27f7fec124a87e6d956e35bcaa6ad00fb4d9ab4288c0c26554ec6c0b6d9105861adb0c05b2bacf9cf1f18694d3ff9649a524c698aae29077a8ae45a6f36a1314aae891931'
|| '165d2a16293142c24c92301f5d1030098b32f9d7bf32b0a9cbdd037d8f38da0caf622181b6162628aebac3c98ac2c88bbea28ee433341342b664152469ad6451748462927ac55287755e59036e45b5757be0437168022687d93801076626665ea9546416'
|| '924c092d661b26753101b33ce14a3d1451a578a351a3becc61badbd04494341352c494c5099c2a8bcff40d92039d52185208a7b45c322359d2f86d9d1fb8f64b879e77dd173eb9dfb5cfd0cfbe3c78467649b3f2d88f8e3fe4809bfef4eb05bf5c78fb0f'
|| '6f5f782be896737f7effcf7ff0ab7fdc75e96fefbdf947bf7ec7ad17ddf6873bae7c104e931d4fc19933173a1eddb0059b4e1d8654249703e4b0f1228a47ab15539224c529a209cbafbc7fe9e2097f573ad06a51864d4274136a369b05eeac15898d29d8'
|| '8a4d33d2ecf0991cab23f84f743f70e7a3db27a97d3ea920720a36a63470c2583b553441ac90189b01f5d6aa96b3d61f7b7bca27bc68b717de78f7cf2f7ca07fce9c84012cc8bef915db2f3df3eba75cedf2c60d51a8f340ab422705be799e12c35419d8'
|| '3bb6240b7e1004b46c7068070e6c587436ce03f83ac55a841151c6a94185bc6283627fc07acaed6eeedcb9709bcb2e3038dcc098a10ff4a9098e0442c6269315f8132e8b398d80b3b43aa1bc8623933bde91b50002bc95011f07e282d0beb89df495a739'
|| 'a5adcb3efb9593ee98b3db6e49518087e07dc6173fbc6897e73febe7ddb5f04a76c912729953386922b2c59a69a53d3992b574049b2a6974a47887fefe93192c56bb5355ca342b7cc14cd1d4e1936919f3a659c884fe0a1d45a620d0b0092ed284315c8d'
|| 'd12a190b90cef192924316440bd908324a5cf84ad8824d0b9e0a9fa6456c659d9d2b051b894a959a435780ca15f2895c6c1dc958237f3906924f78f1b5cee4fdfdfd4eca26a53c9fb4b853882942b975ba931e2f1ca9372cbe18167d02a74236662e640b'
|| '7084a7b52ee222b31093cd93ce9bea380c47b6c96c9a26492e6b114b5b10b58988492e76e80e38e05d856379c195cc2926a3c5fedbfd4dc45a6cc3628f210d61fe3a51ad75cbbfeec69f6cdfdbdbdb6574c05ce0c0946127012c2424fd3ae090e3a45451'
|| 'b60c9fa9aeeca5871e9c33878bc1fdd85e7ba573e6ec967c60ff0b1eb6c9e0a525935f91db24330193d64c2650a4b4260b151dd6be24cb08938cd23ceb8ae346f72ebb2c40096d7297dae4249a228164d45acd56c14d06b688c8c3b555eee4c11a886542'
|| '3013f3aa4458fb34c9858d8c9b03032cf1cd8d040b5998592b1828163c72a44457cc33220b7584108c732bac5a0e13830d70504c32595829b803932f64e3b05a298b1ba6586c189cd49812a48b9426861b4d135e22939031061350174498826135e1091b'
|| '6da8025572ccda29862c2a802c86043759ac8320a0303224ff90a9d56c90c38a500d82f43ff7be160b0ae7f81497df7a6b7f76ef8205c95fafbb2e963430003f5e893aa2f7335b29efa4570d172dda15c36350056325e3c64cccbc6ab5620314fc444613'
|| '4490b1445685db3ffe58e3d0830f3e3858b5013642bc61134561c070fe0b9e33a64da70c361440c71c9ba02ca24a9394b161b57aa7d4befafbe7878b4792ff28577b5e4a8c1599b4b4214213662e2a312922a7e0c807b4e4f1c7129bc5dfd96de7adee3a'
|| 'ff8c438798193b16ad74edffaa673e38ada774d6b2c50f3f1418a84729b1b6a4a1890e99328ea99ed429ce5b64ca21a9406f1784616925262b279cd25a93c8b172fe4aa9a20a417cadf4b4c76a4c537ce5f018644f045b96be9819f6a5a1a02b9c03b133'
|| '662e1c35a598039541661af7aa9642f96cbf7d8ad32d37462f204d16924b9e75e005bb71367bd8baf8ced97b3e7b683c663ffcea91f5dd777fce9530e87f3897a3454e56fec3d058460ce440257c7ed48152cd5673fa787c242f88ca8e3158a29f85b2d8'
|| 'a40bddc43ea55cf23a65cc1094f0bee7e222426bb81429a9c704595654b5449093b93d479c43310305d8553aa51f68698d5746c662510580ce49654532b644b91c7843ae344d8bb16666324a8494d59c8aba527f7c9a4b301207db70cc4cccab53a75d1c'
|| 'c7a4a07a273d51a8c102fc562aee34636674a7c147511484149990e8319af0aa3d365d2c260fc37002d9d4f2b6a5a8e4b4522c7fe66a79e61444b2bcc7e536b74a99426ed18d9957e3ccccf282eb9204dfc19fb35af13a67c0b6b9596f6ddf6aa6551903'
|| 'b16fc1a3b39636b15798c2a924c2fee16cd27cf8457bee7205d661bb6aa7fdfd6c0ffce27fdf5faf2fba4871fc1051864386265e132dc5590c2734818e444a830c13e667292c97a70f3cfbd92b805e95e95398de24859a0a3cc2e213633401ab8eda4ce4'
|| '14494a2144aa88131630eecc7bbcb90c0f0f120e077987916da4ca043c37cdec525f1f6351d7c4b8b0c73a688009418a18ff4d2cb3421163e963ebc861a360249024713eb4cd29a4f5734a5d25732a345636437445904e8282c6c68b0c3c44e6f148e4c9'
|| 'f00628a175392f43dd8d7d97bbaa1a8b161ccf0616674379921201b73c4da097a31c3b5da9542a4e80b22c56ce6d38c7594e4a6d9e61f8141963684d97c35e08fb208848c4c64495aef73fdcdcf679b4ca752b918a5ba981425a369e0427acc3c3c3246d'
|| 'a59f16364f19035954b52297e5b99b366d584c66154e444fd0a2b011b7764c9deb232e4c93c0978a0b73af0861a1e892e2468bba2ab5619c96feecfc33e60eb7cb567f32b3fdf4a73ef6fbaeaef2cd169ebf858d6aeca416f338c1c22cec4ad512e950d3'
|| '10e456da74d54792aed539adc8895b31e081fd0323916545c98a98e89fe539bbccaaa55d8ff38a92f58f9d7cf2c97817043e8a8bb1544a15a7a362ef108ca22822c9939e047bad8d6aaa5c4b7a3c8a89a64761a92475492b6c5aede16176801f2683460e'
|| '1a086fecd7cbc866e3be00a05a71a7ca3ec1b9fb3b30c85d3191d19840b2fbb12687b019a7d20feb2098e405e0514af284c48e1cb016f94437e944d2124a59534ee69d25ad35a749ca284367523a0939d1889c2d02a2d1a068c08e8a3999e04b8102b69a'
|| '9563b6eee4a274e33d5813d6045eae0bf42ae6954820f349d279ee0866c61817d3dfdfafa46c229a3b176a3acea1930311338f4b0af9c23f0a022041135eb27665695ef0b0d6153607988afa229b90f463ad25a124896d327de6843cab55998d7865417d'
|| '66d96915788bd92ab205d7150f38e52c736b45cec4b1275732007bd3053e8a0d316962861c45a889444490d8467777b78bc2728ecc29bb172c58a03830330c965c134694c4190d0c0d92758ee479ad57410000100049444154f7d4a455d197524cf5e111'
|| '81e5af4165abc545e6048fa8448bd2b4f1af9c5217940292754f892a585319cea883c1a736a5344f5807a6d6f740892760f59466b7357f4a45d8309d371b4d625c3261da3d88aa42ed943ca58cb1983a8b05d46172200eab804fea885d4e0a1b5b962514'
|| '9542d201abe6d6c39be4208a2e1351f4d863dccae32057b9ca30e50b9d9989734b38485aa999722b92bc7c721229a548360a0b4cca514894a62e4cda9f10681d2fdb886cc6f8b64ad63233a6ff2841868e1ccc4c9d8b99653c3bc9954266a60c5e5560c2'
|| '40d73958a9702324d2561266596e8cc14200674df062989a8653c4cc58043272625fd858426db4ceb2d22e1be8d389fcde0c723016731239d6a4beb5f928ae8a82a84aac4b3386ebad37d12a57f98e253a2c552b59921a710e9835312808026ae1136855'
|| '761ad889f4cbe8b8148566695717afc2a648de7aebad354baa9715beb523c712e69e73881131f372b9b1865214c0ded80df775971b845949935c033dd913ce667f858c996ca462b352dd5a8b40fa60d8b1a308ce1cca22a4c4291d574634a09eee9e4c6b'
|| 'd1b35d056a2d97cd622c85af906256a9cda2ea625496865346af513865c4392fb3f423d88a0c062f1b901f36e58859f472458f28c3de83c5ac48adfc700e5b9225f917b72cfa379b31199c68a10d66a0e043c02627454c36cb9c21d77af11e7bb456e6b2'
|| '722a185aa6b4318b9dd3100f18a16b268d0d3625ad0370d2a4317e499a73e6d28026b98c513acd52c70c3e32f0a80b990b993460450705f6b261a779ae82c0a0c69a6fcbce02ab5c6a32738159276e6117599651001b9650b0c8f07235572a6c243294a9'
|| '244e597425a02f7248bca333642ff40e14b0544ac38b2adf2a1527918f99ddf39ebf730efd505d11d285dec2772ca11cf86694a6939f3a8f242dad8c61acb14eda28a50a9b11be224687a7e068c991d34a878162291b8f96aa461084303eb6e043cb65eb'
|| 'd415be1d425fca3180a1a9bdd2cc4217084b4ccc0acc99b0141217710599900f5b0e8288e2387519eac7101515a7e496df8be345234c71582bfd424f0ac310e391633d2d7c17608393ce38911727ab582daa2faca693759ec569a28d1a86cdb81827e052'
|| '577094f1c118c3ce3569cc25a4594561ad3e7391923a9b1a6d9242ad2f48d8f4b473b6ea9c5b0bfd14b63a4697aab07c85f59d61ab8c3772224bf2e768026d504737f7f9afffca5071b3ba07a3c8562b25ac3a9cd7eb75ca9d2b8c5f163986634a85d678'
|| '42efb18a596ea7800eb16d172a0544e0a4639754cdc79fe875fd93bfb1b7398cfffcedcf6f29d5982b409664e28c5f6b452ec6120b455b8e15b954e475daa38e33334ad9d8f28d11cfd27a330a34f6ca9c6ab51a351b7572194e88f21c9694932c38900d'
|| '7148c3644dc8c9bdb367afae0c8a57bf9f5cceed0b9b5de8c8c8e2231b48bb3506ae8874c222513c026cc8e2e424598e13c406e9a01c3cfec4c0abdef1c14f4e9f3f7fbe2e2ae1b1f7deefcc298f9b308b44f411deb2884a28ed45bf344d0b5d95326cad'
|| 'eb0eebaa8aa6abdd2f7dc94b28d05a8f8c8cb083a11504bbc468a2ae0511b6032ec2626c5db6cc54b959644cf278f4ea3d73782038decc6d522cca8a32381d954a0dad1435ea4dd80ba2c4089d323821eaefef6f7724d963a8ff965b4c9a179fc251be3a'
|| '6e9daad85848f476e859ef50b29dfca90877d9651fb7db0b76b771dc2a70ad542a055b7909007cc5a665e1580946421803e774941595c67938b2591cc72c2f1538fd216c5e901d368a5d5ff8c9b84ab3003651aa5498952acd9f3ff11791d7ecf7eeb8bb'
|| 'd63d4cb9728ca556be36190e29341161e904f6962aa52a6936942636788468dcd3d203f6fc40968c34468c5216fe54a1d7b265cb8a0d54e4121d49198c19939ccec3de74a9dcdd07593136784e703f76c61986d9f4107c39664dccdc26cc3c051adb0cd8'
|| '81bfcb59adfaaa3eb6d6d4c75b8d1148a518575b361e95719530cf53d29ad5f6dbcf8af7a1b993da998c99630ef062c66b21b123e726ad07bb005accacb85dcf213986f1287694a59614c62988a2deeb2ebb20185365a5e83b5ebd6f1a850165581f9985'
|| '25939560b416bbd10802cd2adb79e7e73476d96572870c559fd46dd3a6569a61a884de647e8f218103f64c843c84d63ae815947e7cda02fda43a99b4f22e061d1b670b000afd999998572699f3f57a932be56aa9b4c33fc69d3fd2cddc7df6b12f7df99e'
|| '835962ebc08f09b21b1d92c3ba0e0cb1de9ae28b1de6189cdcaa1d191e6e6efd8c67400469bd691150dfb4049a0a699acd6768ad646514f5847842b616456283cb2bb025e540d4a6346951b3d9a29edebe11f93331cbeb8d899c7efae9d121879c1ec91f'
|| 'c3c526279f57ccecd9b2a1afc4794c8b7654fef69ab49bdddf1f0aa16d286921f9dd5dbbd6f84fd455bbeffec6ea9e7bee59d9679f7dccf8b588f63cf8e0cc35e34167b3a4ab5aa1106f638d4683b224c7e61140576929188d122621c1a025772c294c47'
|| '838783235b31a1e3c648cf653ffb43df151f3eaaebda430ee99670feecd95a1cd5828830378869f4fa7bffd9a5cb0efa74efb5071ed27ded8107763f74e3cfa6f78ec4d5922356a8269b84d068f5e54167c15b9eb14a44ca3b59799ec53b1a8313b54ece'
|| '860f19bbe8e1871f3d98c659dde195b7056c6521119c4d00a7489c06adf132c0c5da9f672e4b125ad6cf30b40d205e46b66cc9611f5194670097970fc1b8bd65794229e43661446154a69c5997abdd2fbce7af8fbeeca67b07a24ea3fefed76651373d86'
|| '93a758ac1a7d40274be8882c74ccb20c6fe201699c2cc069526154aacc9cf5cc72a7fdd870af97bf26053e99510150807ca39b9c8ca5c3dc73ae38d8226694b123ec09c38d07ab937ebaeaf00f8c21f94765624be520a44847d41c6e908b89bacb3da4ad'
|| 'a214a7d9e09ca749bc18f3c8d238d755175cc0ad6643a1c831a3362254cc0dc41db765439e38705aebdc046664e8ded9e805995374cf99c3f94b5eb667dcd3dde5c4f195974ac15bfa34d0533097ae98dbf2a4c818313387256f556266572a5787212b9c'
|| '1b4d2323ed9f8a0a9f1cfa10e6b5002dc48e687064a4b4f09e3f570706ee120c566557a43f76c05e8d99d3a70f841c588c25560d26781a14b0c1baa208d640434b96510576d5d73bdd8c3c8e236a5afdeaef9f93cc3ef0dd4bea8d41ab34539ec4d4d7d7'
|| '5b54d47072922425a1125e2e6056242f50ad666bc602227448135ed7dd7147c49abb457710ea292c4aaa08f1c07c7424f90ef60772d6b9d4e28318ca1c68a3dca6d28b294785c18b2c10083713434c2104c012a240468d319c317dfad2fe7e1ed76651ab'
|| 'b8efa505faaf7fb92f4a92449a17799d073377a2ed9031a3955b25b35dd4796ab22d474e7e0e50c826f9c04b0262c2c6a0342913126b45b04d075b9876dd8db7546882eb431f7a6dcb3a76cc5c8cc1d86aaa485882aa8821249beebcd3b387e4b7f6c898'
|| 'b2fb07dfbfc0186d0272501e7208631e0d25de216b1d0526623878d177af9c4aa774c0609d3416c85b19e8d10e59392a881918305ee6f2a2ff569acc8cd240deae476bae1c30b37df5ab5fb5044be752c27b6409eb5e8e5356c6bc2ee1ab85c4cb418992'
|| '568a79aa5d40c1e3fb3ee739f9ca5c368d54db06360d59a64c8a9191d819637062e01c06ab18dcf142a7da038f4a04db443d076252dcce67e662a39685f08981e167fce771f35efcce4f7efec5071df99517fdd7a19fddf3a04f7df125077de6f4979d77'
|| 'ed5ff6fbcd03f7bde90f0ffdf10d57fce2e1375cfdab47dff8b7c19bf77dd5be9f7ccb81877ced651f3dfc9b2ff9af43bfbae7470effc69e1f3eecd4bd0e3ee2eb7b7ff2d8797bdff4878bdffc9bbfdff7f67fdcf1f87ef7dffeaf7dafb8ede137ffe6fe'
|| 'fbdef4c787fefec68b6fbeea2defffef2fbff4a04f9ff6a28f1f71e6ee1f3decd45d3ff0e9d35e70d0ff7cf5f91ffdccd776bee6b6875f50edddeadf7a2acfde8dea951907ef7970305b9c42a84c63af93898dcd4b25a54a840dbf153748c3492a97cb70'
|| 'b6e3c2f5ee54674724930401b9d189228b8f51bac0056b0e29382070248392e37f1bfed723fb0efceeceb73c7cdb1ff77fe4373f7febd05f1e7dc30f2ebef9f5df3fefc7af3ff3f97bbfe19b2fd8fbf55fdbe525afbbec2defdde797375cfae62577feee'
|| '8047eebaf32d8d7b1fdd7f5a9abd7a9b4a6556c8cccbfb47947979b2933d6128b231afa86fa1df84953760c135572f2013c05670a2ae8829c36220a7511658153222df3ac67e8f32ebb4b399da50e2e4d4cac96118818bf42dfd303331b3445722c9913a'
|| 'cc5c949ba844f56683ad315b976b335e7fef6f7e1fa19c9737aa6e95e50e4a2123827f918f9e74c0172207ec35eccaa238b344d8a078e8b1c1156d69c5d553d161da4a22a9cfccc40438b09a3aeccd42040572893bb144a4f28cf6d987c09526bde42711'
|| 'c3830396f3c4b24d29ae8f904b332a63c30c60cf16ce4da898ca7831d30ec2e325662286776dbb6d1e86910820346e356686de90d85a87cbce9d0bc1696aaf4b2fb99406870609eb193133294025b8c3e1201903469a1918822cae5d69e1841b4ddc6a98'
|| '7a63042725654af0a2ed8039393020600cac1598cb98c8091b36e1eea1e17af9d19dc7ff5d309a143753d6cad23a8c3a23ed3272f2fb5da1b4497815a39e6a99d266931bc375ae754f9b700c7ffd8b5fda721460d36c92d244294eddb16953a3d1a0eeee'
|| '6e0a3166f88c4a58bca81495ad62dd16bc9062fcc7d2a5c8773a61ac5aa22733935ccc12728127c68d84001dc3b4957396a5cec6a2ea60dd11abe5c6cd0c9b828d4aff0e63d2099931a9f30c5e4a0e742477627a6460c0c538110766dce1b16a6dc91742'
|| 'be725626206213dcce86ec72eb88da82493b665ea9b682ed0441485a052ecb52ad5c16ac54614c022f826aa43e14da1cf6021b147e1dea5483baa447fba8944a13da4da7fe930dfff1d09f6d2b4ee0234c3c67452666860db61c82dc842560f0647b9aa8'
|| '7e684b619413b5716466625e99a8989b8ababafb807fb01556e671bf3cd1e815d67ab334891367736a629e57a2904a8121bce5512d34c5fcecebaa506b645869ade956da342fb5698ab57e520d0cb49cc6a720cce9351a51ce1833e5c8b125ec64e8b81d'
|| '47a4b847461a384450988ee1077f7afb6faf5c78ff8357fee14f7fbffad7f7fcfd8adfdcf3f7cb7f7df783970c26e5798371f4eda1acf49da156e9bb4ddbfd9d96ebfaee4052feeeef16fef3923beefefbe5bfbbf7d12beebafb912b7ef9db07afb8f1f6'
|| '7b2ebde517f75eba78a9f9dee265fc7f4349755e427df38693d2bc81a6fef6e211755633effef6c2bf2fbdecd7bf7ff0ea9befb8f79a5ffceeefd7fdf6f70f5cfbf3dfde7fdd1d7ffcd78d79d8734da26b3f6a65e614b6c10e034d9c6afd8b42bc510698'
|| '4cd0aa109fe8cd77d4ba8dd9adb164e9f4b4d9a05ab94262907192910983a2922335e60461455387284a8afa364d00942530274ed26e556f7dba9c645fae8c34bf566db6be566ba5a745f5fa39d1c8f0b995ac796e354dceada4d90fb756e1794bff74df'
|| '8f5afffad7b7fab2ec2bddce7e355db2e86b797364eee09245af017f03f80b39c63ed035098dcd5b35cecc248ba1852344b89c750ac146bf67cf9e4de52050066b7612b7a88a8db8540e09c2c1ae001b80b490d5b12b8fa76d000010004944415401d24a'
|| 'c576c339a52ea866c0c3818899899c5a8e0733d292823c8560882b20161a45e200c4714c0116b29146b39c26ea854369b2dd2be6cc29a15afb7ef0410a98add88fe02e998c19267183933b71249224213835b685cf4657dd78bd963aab52dab226cbad09'
|| '345b45ba286666d8a045dc921b75482dc21c638b51350b172e64144e7adf7bef6c570a7412d78732e5128ab01e974149bd4e067c42b2589087281e1920978cc411e32879028efdc8b736675c88adb831b75624102bd2cee1c3388e24909eeafbb1c71f83'
|| '438677036021bc73f8d206e3a534938cb1602ff922a7d64a0094e4b8548aa286d44bd3842ad512b17594390b3335c51c67380869dc240b47be54aa6c55aef6ee3473d1f89fdc3b1dd8d6709ca743f8845fcf031553294ca91ca4aea453b832b135582c02'
|| '9d8d842a5f3a90fc198b48a7e5cae19c77be1520e295c76514c1b9117b823ed03d2c644c334bb25e59d86e33cd5c54edca56e6b07aaadc4c2c8c262662277a9363cc89b6bd112e983ec9f88973de0eb16d9085c5a07023ddf59e2a3b110cfde50eb15142'
|| 'b2908d9928cf538c1191d2c4f03ab4944d46dbf6f57157578d311759ea896e128e47e81cce0a0b14e3151779e853e58839ac261d5ecc056b482e0eb5a224cd1187cf6c73b239dba8bbbb5d01edc6bb6163851ec24fa85dc7627c88441a21599b18769e26'
|| '2d744d537a3d162758800c206f63be2af3153211d6b3d0d93c4b87122d30ac5a751dd3551b56a2048d2da8b8590683dac9ce9e18e12b43a3d1626cd75bfffef77f7af961a7ce1ff7eb9330089ab1259bc433fbbab36a4913db982ac6bad0c6d9c8b2c763'
|| '6d5bcd658b1fafdbac3e580d3993369b224d6a8c9ba2c06b23d3ce78bbc7dc16035aa331639dc264a2c2145638a662180e798a6add3d2837d44cb83bacf46da7a369db2d1eceb64bb97b3b1bf56ddbcc358e544a334772b58da974cf0a6bd367b5ac9ad5'
|| 'ccd5d6362c6f95ead2b6898ab66d3ab3dde27a6b3b89977bb7d9d69af2b6998eb652e5ee198d8cb66ae57a6b5dedd94657fab6a9676a1b8aba66227fdb3ca86c1754bb9fa12b3ddba3ee0e61d7b41d1a997ba6d5e51dac2a6fa774f448a9123e4084dda3'
|| '3ea84a7f190c162c58508c2b26167ff9ff1dfaacfa134bdebaf5b4695100651df64ee41727111a9f5a91b51aa496993ac03954b070302c3643c2a6550e8c6cf09aeaadada2349f15b69adb54b26c9baacb67961d6d5d7576eb1ab9ad7b94de1acbd2d67a'
|| '64649b3ea567cd347a1bd3686cad9acd6d4a44dbf455cbdbf4f674d534a30348203221c0a2d45ecbc6a6997979bed45995a4aed28a40bc6ad9c6483f77e79df1e2925202872c0c438a5b2d92d3c366ab0eb9356516a6c89a1c6358349c57ad10d9309295'
|| '526771151b9ad67a4c279d2e3b61bb889921778b44ee149fe0196db4091571b8bd71b517b51eabd56eb9e51623b59f9859b7cae8429db895922ad4b0300b4bcaa106dac2bc306f981867670fffeb0985b16194ac7497a34097ca468be3c1cca441845684'
|| '17c3222ce2c210293893a8a01fe8eb53b486abbf9f6d968e3c52af2f5e98c7837fcf1acb1e1a5cfaf83f3969fc93b3d643f1c8b207cbdadd5332f6f6567df18f2bbde591c958c6692a7d2e971fbaac565d30861e0e32b6055eadc6fa657477cbefbf469c'
|| '38a3d52a4e1d71822871c1be33ce9d1e148bb89dd4ea6192c683b54ad92578f9200b91315ecc9a98198e4f5ed80c430bb1dd34cd4aad34dff7eba77f7fd7f9637e5b4cab5c6932f80f9b2fbba93efcf0f5f5c147ae8f1b8bae8c9b8b2fb4d9c0392e5df6'
|| '9dfae063a7c78da5a754ca7cf1ae3d3d70105761309aecebeb42ffd619e8d0c2fcc90b47acad8fc823d867707c18f2f6f54da7c181a1fcccd79ebc7c6c46d9ac140c9b3eed58830998ae54a248f4942ce12b2108d6e718fd6a898336cadd1c1962c784be'
|| '79a5fe3a72313375c659e3a53730782359a9e638897b891a71cc71dc1aa7704596f4216457648d1b83d30ee1582e8c9123444861ee4b5bb17fa114762953d5c2ae82d0b8782871e332eb64b21b53ee0abe9d2209a50f09b55284a3bf31752577fde99863'
|| '8e21ec6b6c6d2684fec5feb14e77d61e8c0821eef0d226f35b294d2f2877ad418eb5976be12e94d787eb43442e657605a62b5a634d1d7d096d36b097e4cca5726dab30aaeebff8917f7439078b595179a55810a97f3ef8f7bfdca65d72537368f135434b'
|| '1ffb91ca1b674cef2e7d366b2e3942dbfa7fcfe82e1f1c56f817fbd068272b7178ea13eaa91761c34890dbcc750c7be51e56a8ec50208e68ae600430428ba9872c925048e2784b21a523b22a22a7ca34d42452611f99ca741a6e6232c10921ece13996bf'
|| 'c523033c92e230a26c38a895a89e3689234dcd3c2694536d5a3705d588469206a15e9197e21d545742d2385993bcc11616a9904957024a28a30cb24938d41a117e0c7e4ca12eca824ab84405e50b9ac3691ae7dd5c0e2251896653fb7af4eaabcb1576af'
|| '995eaeec66eb0d36e44863230230d085a958afdb55479f8c1aa3d13181c56aa3b0386862cc21476565a8448acbacb8448ef11d069421cf52c8968ccbc864096950448ea2dc113763aa6ac5359061cbf5c61027490b0c852570746d1acd20b9988b94440b'
|| '6266625e99a48099db7a81153d0597c52ae1729b1bc108f86211a320d0542e97899097e39447eb00d229b12dc7aa64379498190de74a71c6cce376c1bc72be62576c7a411090d846b3d590342b0eb7aad7e317b22ef72c5af41c08df6697a609435dd1a3'
|| 'a82f7187971509a5bde89ea4987bdad8ae5a45755e90daad3bcf16c10b2287cf774c63a17044908770317331d64e3141203c90b916f7dc4f1d73c32bf7dee5404bf5fdb27478bf92c9f6ef2907fba78d91fd93c6e203b69ad5f386adb47bc3cb9efbe283'
|| 'eebae1bc4727622927b3e53052139577f2c54194b8b5b904534eef9b73a0ede9ebb2699ae23362a3c0a40cbb62664098039a367e823f64e0458b769d10ab17ecbcd3401cc74b8340179b3073bb6a0e4722c7e9a8519abaaa158aa208f61bb031e14b82a8'
|| 'b2df615fbb70d6448ee975177debba67bde5c51f7ad601bbbc7dfbca4e076cb7d30eef79e656c1c77ba6f5fecf0ea5daa7fe6dbbc6d1ef7be373bff8fb5bcebfb2bfbfbf2dec3828d56a3597a5712157181a7c7e6c142f4aa257965ad85a8013ab125ea0'
|| '121a58364495ae9e35039e0d07587e02665e3e8ec26f55423931a3266ee7348f23de06cbc21c61c7a469ccc5dc16a12d674e2c7304ce5186974632632a4e109d36ed317659e6aad51a58b8096ab5b351c13a0780dbc9719f81c1a2ad9463b9c00e0129a5'
|| '086d29c7baadb4213601a42c0a51a65d8b30c7c7e54624761006f85882170f6c2324735c788eadee8a3505fbb2cb51acda808cadb09ef11eb44ff3cc5af077c0b6a0c24773247da3b8b845cf65834bc91843879c7e7a9137158ff9b367dbbee97d8f39a6'
|| '2608c0b5b9ca58f3680ad0621e46988f251a1a698423f5d6de7ffced5fdf79e87167cc0086cb6dbadd92e83ff77bd9d0a78efdc059b376d876763cb0e87dd5aef43ddbedbcd347f4b3f9e89d6a4f7cf94fb79df3adbffce2dcf377ec1bbce21757fde011'
|| '603eda5387c3a611aea6d8a621d6fa49b168d122c7acacc2449a941346df16e60ee3573046a41dd28e30e1080b372bd2262c167fe103df8a1c3e38b22a512bb164c20a497df90708b29047a50a29834344bcddc826a2d0368143e25863f212c558f89b71'
|| '823a0155bbba8ab632a9b151506a538a2a1185704ed930c571937429248717e3116c48ba52a1a00ce3ac0f930988c288edf0f0925bd3d6e27bcbbdd51af5526560a019b4aa3d9666cfb684ebbb9ffde2aee5c41e6c92aca230f164336bb49a90c592fc63'
|| '9cb8d942adb1b723a88f0c076adf30dc2212062522cb94b670d8611d9c4f0de793c9002bced11d4e3134020d0e8c72873c83b89cce865853185ce0b75386f6910ec94009a04e68420eb34f08558ab8841d92fe853ae955438b85a428d728c99140f054dc'
|| 'ce25ae84f1ca64e3c07827f8de424e91527815807ef236ec28857eb9cb6530369490d5ad322376af141c9676270c3930784542ec95301e6de7cf92c81b6843cd66930c16de102f5958acc9b2ead241b49bd5fc2cea4bc2a231ed4ad6b166a38bba62b7d6'
|| '5a0a43bc9a40c7344d48c3290789bf8997a858cf9c3993db6d573c3587866142ca410ab4639012199d460693a2761327728232cbed0c5af3f5a10fbdb675e9f7bef68f077f71f15f9e5d8dfe4649fda181c58f3f1ca8a58f0681f9e7fb5eff9c25b7de7a'
|| '4e6bc182fe64326e8b16edca591e6ba0d83e0546e5b1423849e0a180338815d60b964146bda9bc95c6196fab9557ca35c7ac290802124758d69c72a58d3bfa2519871c400deffc084fd4ff1927cd1dd69cdfa515b9b054a616d623ad0c85988b0a7a48bb'
|| '5692c216628ab39c54582e3733f5c9eeae9907f5cfbbe279f20f33314f57e37f6b7f7f56d0ad08cfe96fddb4e0acc15f2e38ad79dd7567c40b162c90ff0391258c2c4d72659837b965a7c3088e6746d56a157234d1ca511404942531a5f81221734cc160'
|| '6097f9cc990bdd242cc906e5903928a38e7663a4c65248b063cc4547829d9061250868cda946fd8d76674da3b583e163c649a7220be60531a9c2ee64acb5d69097284e529727524a935ef870a594d141ab95406b5bf021014088d468db769823cfb176a3'
|| '99e3064a69172a710e31fa6449641422a7288b330290b04b4dc5a46747295e2eaaa6db8ecb6c3473dab41979588a96f362b49322e9612cc12e14369ab6b0347597bc386bd6d68ae6587f5cb1752081781b6188cf9614aca2bbab975bc91a4e7e9fa468c0'
|| 'cfbd7ccf7fbb5b53fa04538651018ee88f80a92526073fc3616c12ec2331be4a552add1c94aa3b0c375b1fbde557bf3de0aadbfff68cce17acb15d1fbadf7ef171ef7fc5f08ed34df39dafd8a9792be6e35d679d95ca3c443d272471e91ff14df29ef2c1'
|| 'de14b4948d10b6a4f23cc520d8b64818e076a4f344112698f8070a21c13008615e4c63839821c25a21138424857c9974219c44c65b1cbb140b664a38e8a4b22a1127442a65d2996aa773a42d9302196c589ac10f710915d2396c5c51409ab9587495cdd1'
|| '3e2d48638156304c5bbcc08660146151d2d4c4865181e3a3722cd0c38b1e78fffeaffbf67bdef28ee1f7edffa6e4adef796bbacf07df91bffea0d7cb2999fbe63efbd46636d28ff6e5f4bc12669e4cb4248b89e1f03ac594252d0a34935c108be4c498a0'
|| 'a7768e34566dc1850191e8ef805d9e3bd45168131263734c216f860a8ea18d821e3a2207bc5207ec54448a43625b688ebe72324148496e293065ca3326670362e86fad25f94766421693b29003c2a20bf487322c160e2463242432ca02a6c811331764a2'
|| 'b070ae4ca0f291e9d31d6de40bef0ba46108cdb4414a1b41918823cab1b0e45854ca0174b5720ad4243269c8da4ceb3ffddaee79f3ee0ce404aa43f2f62b44eb71752d79445948803e48c686ad26c007d824d791056fcb7820c6b063432159c819684516'
|| '7625e3110625b21a5612999dadd2bbfcea8f77779f7edeafbaa7e7cba627d6463007e0ee486c4363dc3184c290b0b183478ecdc99272cc5a85baab6bf5bf55da489a9153bad24c620c25ea3b87f69a18b2681791865d30297220ab910f49dc01b4000010'
|| '004944415447e5d903db323d990b9c6fb9e5ecf88307ec5affc89cd923efddef7dc3123ff8e083b3b561f3894fece24adae69d79c0105181085275da3b48241824093c05e5ca329e9db2a90aefbefb6e322a040c0136fb9c8c31056ba5e10420c658e8b2'
|| '2c21678914aee6c0c4ffd7b9c58b091e577c739cb6b29124271d7593cc599739cc1f4bccc05aec173c19f3b49568d261cff456563abc95d68ebbe0b673f77fcb81c7f68abda2eb29bb9d73fcd35b7f13b02ae365dc913661c1db8a634c4c2e4d28602265'
|| '33cad21629c3799e24230fb4faa2b3cfbea534efaa3b2be79e7b43f57b57dcdef5bd2bae00ddde25f69a855133e6748434e36adb2b9321869ee0464c9a8c666297538af5502b6b73675b34769091d89077ef34834e3357d89782cd3b22867c1058c693e4'
|| 'cab0d63a5694634d5dda48a67df54777ce10fde6cdbfb1e7bbf3af9ff6ddf9f357fa5f030ff5cd7401c60f80822311102422f0161e0ea1053974e49872cb381009c2f993fc44e3f5fbecd9c8f3b869b0b2e472ba096e0e6d19726ad80b5b47695c274639'
|| '3a54ce658dd7be7277c1113557bfc5994ab24c65b2a7384732af84186b12811cc6033641421675f22c55ab7359bf9cdb7ffa3be5540523aeaccc1d2c1724d4e63ab63b486595632ee91baf6aff2cae5d67fd9f79f2c49fb291450f869ce4465be0e02887'
|| 'bee4b05f50444c01691510a635a559468059d77a67ee3edcb487b654f9e3d7fee65fbb8f376e73e6ccc977dcb19cacbf844f0d87b1e83f35126c805eefbbaf8b339b6ae730e3c6e56f8b5c590818b14e8828ee0e2430464c6462d41d258509830ab8dd72'
|| '92b648ac7e3be1bc7a762767b9644e1361a120e90ba4b0500a3107c8d7844fa83835e8a1563326d82de93c25d76cd80a670bdefbf6f7fef2d3c7bffff10f1ef9c1273ef2998f2cfd64ff27473ef6b18fa5f834108e3c517f9b196abc3bca9dd11097d131'
|| '34a1b6581243c6989b51a7adb92589af28526803826c04391d42542591bf089d2b160fbc48b7db61e638e4f1722252a8c8e430c956706dc7da3db6e3ebf6b4f088b0911432e03d80061e79c4ad1ba7756f6547ea4e07a195c583e0f0136b52387dd258b0'
|| '0390cd45324b61280b8c2bd5e364e6b557df3cfd6b179cd5d37fda0d3d5f9d7775ef095fbeaceff25b1fec9e7fc3c2ded99fe8af1d76d8a9e583facf2eb5c3fed2788bcf78120feb4a486cb575ae2856405db3a24236b2f88fb11159622cfcec6cbb8e54'
|| '6547ac889831520a84a825b78d53f4dcebafbb7ec659df3f7fe6e2a5ade95d3dd32b291cede1e13a456199646a081ba6ced5e6093b033792bf2be93a259dd0d91c1b17e9288a204f3bd7925457c46490b1825bb14813b269e27f554e135c8c5da6bfbf3f'
|| 'ebef9f93b4a93f93bc09aaaf942d0b3b9c9f049980800a1b46bc7d032be41471f023606bb079760d95ef0d8bcc297a601ef16db7dece4992b252baf8baa194a146a3416118528a2f28582e883570638c99b5aefc409f9ba8fb8b77a52ccbe2df381b3f14'
|| 'e04529875da6e0218e6e10688c454ecee544e007032686ed125e30b5aef46a5d9bedf2f26717feeda10f7ee7d23bb73e78debc40e49ba8af27937ff2c9c4d7dff49320cd1d6b1d9083ae314e45e5cb0e34a3363984b690cfe28a73b76cd1808e4efbc1f9'
|| '33bef18d6fccf8fc79e76d75d6b9f3b739eb3bd76e73c6777eb8cd05575cb643fef7c575761a9fcd681c4c2c89f1b65a2db2e2fc2a458109b239fff99e6186ddd046ba2acdae586b952af48f7ea11fc61173172a22ee8a9f2c4899c2cb486ad9ddffd013'
|| '332eb868c1acef7cf7fbdb9ef9adf39ef18d6f9dfbac6f7fe78a179c7a6afb1fc0c898dcfa8fdbb24692642c3c4735770c7d97eb644961b4592143697afcf1c5e5050b7e192235eefdf6f71ed4c45ab12cc34b6b252a91c813c7090512c7d4ccb2946ad5'
|| '0a95238d978a9898d59277bef1ad78031f971dfde007b7999191119d414fa9e148ecce49b4d05922d0a38807a1614d5ab2a6946ebbf3973a495a1ac6e6183d30ba57a33d48dfa3519cda2784b9cd78318c7e7deb9db238758ad63b6cf248b35a0a17e649'
|| '234ee46f5b632f0bf1d549f06d2631be56a418a59c546048e66b2bc9a801ff35eceadd6d68243bf8aa1b7f3ab7ffcc052f1c4f90818101dbdf3f5ec9a69fd719874d5fd227292126358c4ddca1c91a2aac4b206c3b6c25242a8c530c1413a698b8d87119'
|| '93a64d8eb064806c4184899ee3840c5b2cad4c9864c897856032ca99c8aa802c970aca29424f414104679529a04aa94a49a345151392ca339cc8a6a4d2f8e7cd454f5cfd9ce7504ae35c83aab4534d059fe82e577bd9110909124af40451b1242922c419'
|| 'e5e2ecd298cb318a46c9222ce44428f155491614c246c6789b57200dbc8418216633b8da022b496b4c3a85fc4eb9e4a1c27add3281653117822fb55ebcd6b571030d19285bd88c6cf4599e90c5429d83442e59e4c4b9ca804f6ea9367de656fbd773fbdf'
|| 'c6868753141dd9a49e23a3dee947e661f7d1a9e93df6cf7f5b72c28d7fbcef849fffe427c7fdf4cf7f3af2f6ebeefaefef5d72dbbfad8d636a467f57cc32e0904bc6526440b4b8312f8ac55ef2043be28c841cc690e4629627ea3065962a69e65e6c54f9'
|| '198d2c5141294ae356aa8220a272b98a7aedba88ac74cb1c2932ac695728122b1e704639cd136c0aa3bf4f1dcf6780618a0ee22c6103a3050b16d8151c364e4c318bfc982813f797e7b9143a889bebc553fb5b6166766f7dfb5b6c542ebb14a785291cc8'
|| 'e2b37db94c019c4a7898e4a47fbc088a10d63ad7d5b52d66b4a456a77e66cbcdd6dd95505d68d391e13c87e5aa8c72d88015722911a7b0649ccac85715cac11feb0d1c17261d2a53de2d087b3ef5cf47961e72c3d937bff06dffefe8daecd9fd211cff49'
|| '31a2355c73e7925bba74c045a5882d6c4130953993d9943af60b2c28c7fc7292410a8b617848a0c3fe8c6b278466abe32337f3b8b8111c9be7b5635d5c3a366df291e1b376fa9275e147c869194752e440b620866e84b438f7066babc5da14a7897bddab'
|| 'f7b6b4b12fc524fa89ced2f5d8b0d96c9238239698cad55a0df4aee191d61196cdb1dad48e36a5becf2c6bd0a13fb8eee6cfcd39f4b4cfeef21f1f3df9e19bffd55f2af5ed1b44d58ae0e98ab9edb0c7c056719a29a71b0ee34ef83a18e1c5b052ad658b'
|| '160d38e97b3cda79da0c576f8ce44a2992b111ac0437b147890bb5e0dccbcf79b4d6546f34e2aeae69763c5e92f7e08394e1e4cf8a9e63496495f2f61863749ca3042f270e35257f2aa9d168b952549e50e74e5fa28f09b4cb6d9a2f5eb2b8933d25e14e'
|| 'b55a73666fdf2594f012258e37e6b1864d0e0e2ea5aeee88c20818608b6fe1141aa75154aa44a4f0a218956abad63d635a96856f6ec6a52f7ef0f0d3f63dfdf46b517b85580b162cc060f74f38062b6a6e7ab1f55a4c363d75c64ac4b07758f5d8ac71e2'
|| 'e2a8296b7012a20ad22b9929120c2219dbb1248c3a69180eaf4e9dd2c942e142700c8934a20acb8e2696b7361081242e0b41864f4b95c89081530a87f46f94b4be11b0bd1f8d4438042bee7bfae787cbfef9e881aad17aa16b261c4000eed4021c006579'
|| '6571308914fe93e7f2ec22226bbf90d49150489cd3b1a1c316624112123062389c421227e4035092b25c16429417791282245fa8e80c0f66c6b37d33af88b773c67f8a5ecc4c124a0d162f46221b992a5425ac00240b588764dc98b958c40d4e39080b7a'
|| '0a8f344ef35a96bbb735d3f4632e8c3e1e93fa7893e9e32d36ffdda2e013aadafbb154553e9e06d5ff519569870e37e9b0526dab431f7a78f1cb1eabd5cc9a540bc20686584689881591c527cfdc65e430360ee38f1c52cc04f9622cb6038412c2780839'
|| '9723e53066541011ab2c732fb4d6edc919473609b3568c633bd6c4a4288e53ea5c056f8cf9a82f5c642be5c6fd7c8ffe191d60e0b0043351c7c68a46e0c190537a90710d8380703858146dec8731d86109aad278172616b29999b4315669950ef5d53b33'
|| '8da6eaeaee9a4e0e0360e134891d09ce8816a7a492967ce94bf241eed635fc3dd7ff7cdb5103c34b1fbfb2acb35f84945018305e3e521ca1266093c12e10c039cdd2265625d8429e9338c0ca449473a874d4b5832e4ffb6846d56fdff78fa1ffbdfbd1bf'
|| 'bff0dcab167689734a1854b45ea7bb56fc4327bc20a17566530acb216cd712742ab85a0c03b3867cb00c1d68a3cc3b9529fdbfc4861fc8f2ca7f2a557d7fd252ef4d32f3de20ea7a6fdcb2efae8f24073b32af27524ca4c0596e474c3991d81959b229fa'
|| '44b131585f8db661d8e368e35f167a8ef60b4dc5a64098a324d8cb897182374450394edcab52abe738539ad3ccd4ec566aded9d5f7cc03621b7eeccedffde5d33aecfe9432d543b5895e353c3c1292832bce441654a8257ab323c644156ab51a70fc5ad9'
|| 'f0ce2140296aacf678e28945244e68842f235a6bcaf0299999d12ea1366e067949315e0a308761a0962c59d4e971357efbc0469dcd73690bbdc94138dc44909546c7c9b12459f8dba814d8d598ac6746776f9f4b9a0dd80261b9712b716346e7c8616e87'
|| 'd0d725696a674c47e614defdfdfd76ee6167fcbe1a86d7e0a0c6c155a7040e687757951a2383c033271d2ad8bfc51cb5e4e09066705ceb8d982c0554ae4c0b6bb56d5e77e79df79f76ee35d77cebed1f3d69df73cfbda13a85223e25ac60424f49bf1bbe'
|| '532ca65656ef497ac2bc8445f20a42dd220f2163d88508e1f8844ac5040284c50c6282f58cf2d2281442d9681d8509b72a11a684f4c1b2484a3f583068a5cb92fcdf4de43dbf3e3c44a1a666168f9c37f7a8636f7ace736a23ccec56aa8ec4e5579df9d2'
|| '68c9f001d35c509b1196c8603a6bd45256911a9581103af42d6217fa22cda3e420af904598737b4288e329244ee4d8509cd41cc265200722050c40b2c064507d25d244521f62d0d87c69033d20f9badd32c61dcab1b4af1b97f56c55a9c041cbb1883872'
|| 'ce8299254047068f1ca75b04a01d48e35368b9ab47918e6a3a2af7248e7b14c25c47dd31e9ee91d47537ade91a49a93bc6b1a9d3b51e539ed6ab4bbd5bc54ecde85dbc9d01f335df5aaa5879401e91c9157179701195871d26b2f790cbeb22b373ed7a45'
|| '2803087b2038014158aac659be4f500abbf15694043a8c657332262c364ce1391ec1728c226b9e7802faae52a19967ac8de1300a572a0144cbd3cee584f6541f1aa2ee72cd2d2fd888913881d32d384cd22733632691889ed33faa6dd027a9ff648b2ebd'
|| 'f42262459c8fae67f20f80e4844ac6497819a529d09a1433290c28ade1eaef7f6df6def7cc59980e2fbdd025f5bfe5698cc3d6bc184b7182603085dd76788ae320a760f242456c28b64ac5d64c0bab7d7b72d0fdd156aace8baad583ee5ef4e76d77dbfb'
|| '6d5b1d76eaa9e53588306e31e6aecd3367a328286429f4831d5b5917d14200b67808b148a8c212e4a9aaa052a9b75c25b5baa2c36a39cdb9dc886d3967530e2bd5aa231582c0a17df3283fc63c1552f0a298590ac5f787184d27898d49164a89be42d22f'
|| '3313330892c8b82b6528cf2d99a0c48e4d1856ba4aa44ba54c87a5561e9486632e53d0552b55a775613cba9d8aba723cca956eb60c8e0e968180b9adbde48135a113eaeeeee60c4e264d766d45d83b98e5d436c04ba2549513cc52a944395e7aa5bd38ad'
|| '1ad0cd9a1f00001000494441547638323242a5206a772815c72138638e49bb049fa899196230752e918d9989f14ac4307ce7d865395bda2017731b734bed90884911a35f66c800227270be5b5c2997f9f1c763a629be5efb5acea64deffd7cda1abeb564'
|| '382f058ac826c4cc20873dc552089c33626a613d72589395c1eb24ec61a81e232f08acead93971e5037f77f703e79ef2c38bbebff7fe1fd9f345fb1cd4fb9c7df78d6833bc80c06628f5da88ac152b2c386baeaa30e140a8a8305510ac72af3a1f04b251'
|| '2a263b8c07218f52c7f15398f50afc3a84d564d46195fa20f4a29d23451928c11415b3cb916bdb24f31054a986141aa6deae8a4be3c61d471f75f81573e6ec3548343b41c595eedf9d765a6f5723f9afde8476ae6598cd78a3d2587ca55267d275e29611'
|| '837c782ebf21721197b24e91c48b4c3ca409024c0f798e12260909410bc18024940505e494268b09ee9047c047cac692948d7259e780998bb6cc4c018ee68ac453f1d04cd8531d08a70619597c6ecdf394a2282263da9b4a8c5319a181e1112ce644598e'
|| '05cf3aca81a82c3451a94a6154216c3e64815f962b6aa539b5e25cf5d6a6450f2c7b58af49b5665d2b6127f50ac70e2d5839242d08216c4a6cc15a9b6579f6fb2c4d7f63734800271015962fce32368c71b5d6b1d6c15e61587e261645d78a5b99382939'
|| 'dad82c276799849fb42d08fc8b100f74a1ca65182fe263ef80a23c8c4a792c0ebbc2f861ec44bae575840748e497cdaed96a2e2f9208fa63f9c712723a377ffefc70fefc7bf009797eb8e33efb94f6dcf3804aff2db718a9b32a11ae434e3f3dda7df737'
|| '56f7dc73cf35fe2612f8a045e7569dc898d015baa39f76de2eed602a9ff5b889299c2b666c4aa39f48cbe532313359bc742bac71cc4c122a19e8fe7e476bb8be7ae407eb2fde2efd11be107e2d8b9b8fba3c73a109089d501627052f6360b3e0efc03bcd'
|| '2c5629b0359a5807e4b466d2915a566f96a35adff339e8f9626e6bdfd63d33f737d9b46d691dae20089d8cb5e81486068e4052602bacdab6a1304f08795c90c57a02d324f95d6386a1c9d8518e3071aef82d5e8a199464293998174c54d814042d8ab0f3'
|| '903e999958c16488f3282aad5aa5537583844ba6d518b8437288801ea006f609682cd843176415e3ec48910923ca1976905a6a2639340c29acf65013eb486c893072645911632ce52522c1dac18c31431e111315a401a221e680083cb32cb3a131b4d53f'
|| 'ffa99031c13d935a492672700beb9a5452b03b4796d09ec4ec72ac75d6621dc15a33dcc0fbee36526b4282a3193b837e3b35981932b50911dced780a1c94d2533e2643cb06b8548d0046db3a98b923ca4aa1829e92a10099ed4ac6af2415d6836e5ef0f9'
|| '87b79a557d6f7d70f1f93669a6a1d654ab94495efc313ca4309e84b1b2201344a44d0832a4112713616e1ac6561f869569335217bdebf1658d4b87b3c6b17aa4f23cac8fd0713d847b0a9a4e62884f813453d4655fdf030c63e27561d736d1764b271b23'
|| 'b8b882141638107548c69a49617114103bd45e54883aa176048793d0aa4d1a0b4d415844b4b3a46dab20e55aa46c4c8a5334ce89a84d8dfa10299d532b1e6acc98d97dfbb488ff82425ab0608e54906841ce395efaa7475e5a6d652f9d0e4b35714ad520'
|| '24d1a7ad87453d4b8c3e155952e4880b42f698bb5dbf9d6111608da1898851ced05f17a4a187c2611ac82a2af2102a94499de521f234484e6e25a4f5bc989998b9c36579a493b131c2c58b1751b954638345360cb16068e80f5f4c6b5d6cae091674a503'
|| '8a4a65920505a78fa4b1c194aa35320ab811e324049b0c16e018e386a124a5b0e8688df1228a02e3e266c3de71c7756b5447b3fc03bf9cc18d728c35f3789058f497d93c4beecfe2f44e5b785f8a981904cb70e80646ef485158aa9023ae0e0d8fecaeb9'
|| '5cedeee955109902cd24baa2e6f21b36381ab7e0631dde116cb399b9d1cce5412b1e76461b4be0bf3c13734d4ee1456eebd0c482207f96c6548a425e5e0f91af7ef58795ff39fed43dee79e2bef79c74e655ef3ff6b42fbcf7c25baf7e9f49b73d7059a5'
|| 'fbc01f9e74d65b76faf7fffc8fe7fdc741fff13c84cf7fcd075fbbe3cbdeb5cff35ef3fed75e77fe4fdf9cf44d7feb40f0cc035ef4ea773e17ec26bc7112e40003660b91cc0b21c496d717a134c608ca32eaa9698fd5246b79f954442aa58a01f6260882'
|| '026f7921109cc579137b93b890025c8a15537fff5ac9b060c182e4d0830fbae8195b4fbf24703c4849e6643eb2cc570a889ca10c0aa71883b05aa6a85c423aa5189ff5e30c6b554854c2c69910534cba1c94bbdef0afc7064e1a6966effed91fffd1b72e'
|| 'ba430f16a7475eec94d1c45a91834acc4ccc0c991459d88c03a1005d281a89f17e1e6604c928c11aca414e41595380c3ba384f486cca15b64588a389b49500a16305e72e2e1c2bd832572a253518b7b828de488fe94b471cec1db77363bb0416e4b00730'
|| '9c4a9b3b3206a76399250bb92d31e1c580345e789b70127514900a036ac5180984829fac332a30e0a149c6922980338f41a3087901e516711750b319b3361aa7a05b4faa77a91cb92a0e9e73bc8c3233298c8bd86200bbc43c21b14766a65aad063bc988'
|| '1ea349af59b366411e37411d1105e414954b259ca8a613559ca0fd9ab3cb91514923c19451c48cbed084b91d16d8633824b4c54f9f726ed4eb6149776b54db20f72f2efbf6132fdee3395f49e3faafb4cbd2ac1553de4ac9e808071cb0fb9cc9988012e0'
|| '3f541f295ebc583b728c9705d84950ad92896ad4ca03ada2be67e6dc7368ea6afd5ff8ce0d2f7b527f15648368f7e498aa27577df3a8fd58adc6182e8309d4b6b249c5b64458b408176278620ee3894d866cd15a2012924c092553a39241862271f2c612'
|| 'cc87dae410ca5c72a8b382d08808fd315922109323820b419058c8e1c44a88508760709592a13c6d62354aef7ffdeb5e7bcb0107ecd5a0552ee71cdf70d8f1dbdcf3b39feed765e9d94192710031e54f40c9970fd83375f411d960cb24322b74dd612551'
|| '8b36524ff2443a25119088266d3a246921692f21fa27ec5dd097e0c03288c09f412b87525fa10326421d2eca115de966e695d26b4a48df0c0706248bbb8b23ec466b6a34c5e5f72efc9b4ab34ca769ca228f2cd04588052dc2c62169d862d1abbcf98a23'
|| 'd3c4a9972cea92a988c92845019c5ac1d3288d455fc13c1c95c2885c9ee6c670fd436f7b5f4a6bb8f2522103ba2f469410410b8b650b69d8143317e304bb539cb9263ebfdd811dea41f4eb34696a5f0af6a20aebac375b54edeaa1200c5e1d55f456994d'
|| 'c21ca7224a394ae0a0b4ebe329e38a2e10939bad050babe272f95fb9648ca5fb1f7c90ebcd26cb86e6200f3313338fadb23cae804b9e67b4cf3efd1de1c84e4b15bed6ee93bae00b89ab9ce9ca7ddf4e55efb7b83af3ff5434f30c174e3fcf05d32e4db9'
|| '764916f45e9c87dd9784d56d2e55a5e997726de6b95677cfabf43e63de4093de3c7bf6ece57c69cc05dc64568e96a9312512b504fc2482cd181bb073325ebcb4ebf1f195286a3ef9073e73aa66bd11f574771b7c3a655c54c629690ce743c1462cec9e30'
|| '9a9015cc153193da65e142436b797d64ce2b96eebcc3f667d68cfd6ede1cbe3f649747a1210546393962adc8b1a618f8d75b75d890a552b544e81a1b6552f4a2a312391d92d591da66fb676f7fd3cdbffce8070f3ee213c77cf1ec1dfbfbe15514b5267f'
|| '9c7c32b14dd3b2520a8e6185e4d330331006ae454be9101166868e8a14d24a414e4564d9515052e81f122b21a246dca4165e6682c8407e8b96440e4f214be04b0ae93605386db248a325d5eb2d7dcf6ffec8a8bad1ee25d31ee39c3182d015cfa25fa845'
|| 'cc6d311c3ed34a7e8897dd0e2eca68606048ec40070a18584aa06fb5bb0a87109a809745f3ac382985be0a092766a1c01f341a778ea95aae5096612c7744d104f7b2a58bd9296d64bd9239ab94a2344da952a9a005fa4ed01e3191b35eaf532958f92512'
|| '452bdda8c78d56535959249c2bca9057840499da91f6334d33f5cf47fe69daa9a97bbe74b7575a63604bec98010901230bf60e501521e472d88b991d85115ea14338c8f9508e2a1bec3ef9539fbd7faf17bfe08b7173e8d79ca7ad088711b2e762fd2711'
|| 'd1306c1e70c918445154bc50e5f011f0be4123cd06b5f0fe1f96bb71725aa64ad73625677af75b36cc5ff9ce953fdcf794cde8b7a6a2eb0603f9a962fcc27239cf93ac2593478c7d3c1a2b9b18a190830162cc31c9892cccc0096151ce61a91966b9254d'
|| 'a4424c7cc249134ac54860d849de220be35001da714ea94df04683898aea399672c71673cd12e1c453082c095e192197645f6134b458bf2df859f469e088c89f7d898290f22ca5805d5de7c92d7ff8f56fef99376f5e207ffe4336ac8e0e87beec655d77'
|| 'dc78e35ba2c4be2524aae658641c4eea72c866b16835099fb130ad6512424262789058ae49ea75788c0d2129a468e718629c7a1264d008190e7286902834e08005d3c2f19289eba08d6c58604e84b878251a788a4311849a724cf0020b4524f5d3242639'
|| '6d431592cb39471d92f444c4cc2b15494a1637644ab4343dcb64a54472e3dc9099cf3efbbb5d4aa98ad20174c831a659d139f2b0e0032fadc9608c0101599ba18e230bdc643c0047514770d0c4c0dd12c328026cbc84cf61524f33e77bedb1c7d0ecd92f'
|| '6fd11aae38abd63378be39dea89d600abc98b9682538499ec8c58cf3779bf7d4b8746f60d42f8cd2710c0734d02169c89a638153d8f81dec3ec1a603562feaebed3da0548aa60581a6348b4989f0b0ed82391ec25bc6360ab46bd58797eefec2172fda67'
|| '9f7d72142dbfe573d2150b2eef0a4c581279a01bd1581e44c4cce0ad480337862d45260868d6702fe1421fdcfc6757fccc673fd7aab05a325137be737595adae96532a9532c6918ea955c9747553d0d5c34177af55d55e676abd19957a39e892fcae6666'
|| 'fa2ab51eb7ebaebb3ab05ded7eeb5b3f564e5a69954861eeb68bd13709317321a3c405e7300cedee2f7c516b97ea4169bbe6d43ce7ce9d4b2f7ff9cb601a70098085f415000a19bfb13d48ba9025cb4d2ddbaa6b6cd99ae2677ff5e0bf7447f1174cdeec'
|| 'cf9a8377280b172569c02693620c648dd281216d0cc9c9bbf44398f721e490b1c9c4b1d08a12d86c9c3ae582cab38352efa72fbbe6e613e6dff4be971cf5e5efad519e77bf7ba1c9f2bc5b6bf94ba1b63deea31813d65ee9939997abc2cc6434178e911e'
|| 'c5656c1d8d3271dcd214eb1e0c57d66f8b36428e653c155918af832392437ec154da6bada2ef7c675e1fe22b3a5bdeeb068a2ca5488bc65a1736a520578129e4861c249fc6b15a903848b29e3216118b3d41d67005f9c9599274803969b1a6483d631461'
|| '7127051c98b9e0cbdc0ec76ac1ccc53877d52a839fd86fbf746cd9d8f8e5175e5c66cb3d4a188e1628a5d03623099959342099cf82a525a23044e70827ba1dd6172963660956929199c1d71414866573d71d77d664dda029bcde31fb1dd0d736b5d6ca8d'
|| '622dec610e1214fa48beacd710878dd6c307eeb7fa4fe68aca53f4d86d374ef67ae91e3f25d7f872da1abc9ab3c622953771a6edc8601d4ce17806da606c1db57092dac61a36ce0905f202a6151c53a0af4b14679aa2d2b4a8d2bbcd4b972d4b3e7be925'
|| '37be6d73393185f5d29249f56200001000494441541677151ba1d64d31aaf194636e4f048bc0c9923f4a92169236580b1160e2d99c140c410c8099c96539054a9318479665c5c2582a85144501266942699e1506828d0a9fba92c2b885674e0e654239c2'
|| '1c6f338e1c6b8aaabd546fe6a4c32aa51993c57955126754abe0ad376991b279eee2d61f4c9e5dfe977f2e6c5c7ef9e5eaa757fe289abbcb2e4cb8dc9d77065d49feca68b8f9dfbd26dcb1a40c4790a5f83b67794a72caa18c465f4c091633b023d86e21'
|| 'bfd42318bb031f0b6ea2b345bc730316143b5204b9d2acadbb36c4ccd02d25c2a2287aa636853e092d1d1a200e91ad894a91268bfea350610235c82a60e552322183bda54aa8298f5b88af7ecbb87568d552c91f9bc7cca4b0400a61a1d323cb72f44e1b'
|| 'f54a720a5b491cc8a2cccca43574738e242df28a6ce2d885a129704fb1e9cf9cd14b1942a9abd1466c4a369852182048888095c200a471038b8bb6bbecf6dc94c5e3a3c9af67d0bf12638c15bed2afd8a8c881b6855c8615c9780a196dd0b51dc206765b'
|| 'de6a3d5cad945cb3592fe40ee07448db200a496c9a8dae4695ca7fd5babb7a3338d6294e66007b610b8544905574cde10ca39d2d57ab4b76da66afa5e857ccaba8228f7b67cee4c088928cbe15396cb2922f6dc92944595ee30aab94bc288a6864648855'
|| '568f50387adf9b3d73fb6726a4b4b34e93a380880d318545e8103aa425cca0ad4379867ab90bf042a9e053a10fcb2ae720c5cb9da571aee19251d6e68a9871339103a11eb3261c1223d6be0567383f6ec9d225e99c3978236d674fc99399ed8bf77c719a'
|| 'a599451c2e7709a779750c97c37a1391e45987350506e85c4e810998f3d83c99cec1c3dd7ecdb7063ef1bed9977232f8b9bc3930df503c106aebd2ac410e733b810dc29aa9528a2869b58ad3359b5a62d2246324f695031f2b69c679ab2acf205d7d9fe3'
|| 'cae7afbafcc6d7f7f79f5da249af5dc904b00922606ec9595e5e1bf29183132c76a53441ef9052bcd026581b4b11c61deb310c143d73514fd667467b8b7c694b187f099d70c4d859848e159eb811e6e44874008cc44a056114762f904628de1877dc8c20'
|| '45d19373cc448a89b94d327f91c0cd14b7b00e0486c40185a214c1d415d608c67ed35babb5d752acef915684894539c6ad84faec2c15f6ca193a81f60819ab350c0569689fa7aeb7bba73167ceca3f0743e1f2fb96db6f9617c89205c41a6b9b14284c7e'
|| '1913197b6626494b1c731fa7b62d3b6d5aee68828b995d540aadf0421cd3bead2fd1e8b8a05d7b4c1cd6a25c5967828181811585285fdf3b2a775bc59c406e66e822728ce529fdd372dbc85d6378a0f9c6c366e763eb6c88f8111f7863e305bb3cef27dd'
|| '95ec0bc3030f7d396b2efd79abbe38ab62bc431c9b6aac8e11c620204591c113a830c82947a2032b43a4508b15a58eb04f9329d5a6efba6c20f9ccf72fffc1db7ef18b7f963784dc2b78ae7f0ceaac3f934d9183c6141f4f2e19b8d5f259262b085ba194'
|| '39c6531e2085c1b7d8682d9c329b2564e1681136008dfd8731b9c57873d41b1cae532bc9282a57e1fc59aa375a70c04a6451e684c768e8b0418ea5c50323d4d5bb350dd55362538104018ccb602151942770e26cbea466f4b77698d6f7c739fbecdad87b'
|| 'efbdd37c384f4ebef75e0729e9bc2f9c35e359dc75e0aca0b63b8fb4b46bc4241b86d286026ce8a498b40e482e454cda6061c3646bc2216ac229845844a23f7a2621c4154296c50c216125320c4347286f910cbe390c3e032f321a46df22224b6135220d'
|| '47340526f2a92f495b146a85a20c6fcd8638009291a6a1e6306ae7244511da4b5f60b0fc163cc7d2f282319195cab16101645290c7186573d6f998aa1b25da5da9e506b82a2c6ea4c47888444639f108c3104e79828d3ca2063e6d31f0a9e125a63e3840'
|| '156caa99e0041c1c4ed7f3b449183c52587872380451c85403aef5c62069bd76aa2c5ab42b5be728c529512b4d566b2472e562cf169669b3d450da84e8372bce1fc89286ebaa56280c345eb0328c5b48325fa4bed6b0f83cdf0a2a2a8b1319820d39f423'
|| '65d289d403fe64a04b96252ecf5af92ebb2c725236967659b4c871a8ad6c5ed6e2e32b7890cd0bbc849f100101077b7396483e5102db8c4d94091ff4e3c4912c4795424792b9888a1aa420539b2c3810c9e68cb59ac43e188dd93a98ba2bd294a3276715'
|| 'b2c7bdcb233a752ac8a43f508183849dca685d442504d6fce8230f6bc4a59b227faa1ed09d34e68e839e8275b55aa508f37a7878783966408f2c7a66c5b6ecd43ad9ffa187ee17cf79d31b6fb5f1c0292aaf7f3b6e2efd974b466cadaca8126ad2187307'
|| 'bb09b11166b1259ba243f4c490cbc15ea13b59629081935126323024d3f59aa034fdd3d7fdece73d93e111457f053367c047392822bcdaf515c14648309017ba2c8ea9d518a22860aa9431af4686c86001e38429e2881464d218f94a84fee1341b5a3169'
|| '3a6327a16374373a4f35d6b362dea243eb2c5ee2731808121be9cedc320bb3b4cc4c4a192252e4588849049131c7d4433e521803c6fe13620dc9b08ed66017264f281d1ea45a80995c87e36a0cc58d119297db046b0b31da31a60e8839c108a5441c9302'
|| '31d278afe3246ead008a56bfe0105210945c9eb962ce7564324651be0a5c8265a4ca6bfa4969d1898cb38c053323adc88d8e099122248a3cf0673da974a8b60ef77469e3d07bb14048426845bf9212529a491be6b0f867f1b4c12f6676579dd5df38fee0'
|| 'b7fcf1b93bf79d3bf798433e5e0d9a3f5bb6f81f540932aa0f2ea10cfb76ad54a6d648831433b01282ec908e99092cc861bc334ac84446be62985ce9dd87ebc9f147ffef97de38d5a7cee8764aefb62653ca72d360a6d7d692e18489c4561e20c7788cde'
|| '122d954a247342211106864a01218d896d636290c6c0877883a9462195516e932611de581125b84864b1888853cb44a49522a334296262ac158425bc020725c1b17ca4b1f8c369c3924e79dc44794c25c8d61a5e7a7b4f55dd76d965a70dca662c346bcf'
|| '5972c28339edf891071fd8211e6cbc3ed091ae75f752a20de5387428f5f5521d8e0971403868a124c9885963432b93821cd27d08874964a03157678e2ae4898c451aab266be4801238103833251b288a15437b2007501ae4a8ae2d3599a832a38f280829'
|| '857ee8159f14126aa09d45bda0a79be467052d71f20136d6058222e86ddd6e6626662e1a03675b0e9ba25a91de588f7a63991cb8170e54824fddf07748f0d23a802958121b4a3116ca390a9873bc75b792fa602b70d835d27a5d631ba1bcd18c5496285b'
|| 'cf2b619e6adb80292da5b435601b434beb69dc6caeb53e8eac860146619934e601b36e636cdb3831562dc3ca8638512dcfd0adcf7ee23ffeb9db0b9efbaf526432389370a21b948868388549400e162ba02e5ab29886f1f285a1240ddbc9e1a4801709c9'
|| '184a18e0845529e5d2249626e38a1cd7139cb53acba847cec27272d473e4209e256c4ec4241b94a4736b290cc334c91041adce8d171f17c2d6c52925d9ac816dd112fc08f68a894742ec8858112984c80067f407478ad9e270417aa071af7fd41e731a4e'
|| '1e0a51491333234a24fc08579b1f417c4b4a294e127846c89feabbd56a11ec5a3020194bf9933b296ca952a9140e81538ac4696366bc48a4799cc85b1aadd3d5dfffa1d66b3fb2efc2341dfa3a8d2cfd705927978f2c797824e0960bf1124e389d2cd634'
|| '9c4296cb15715448b066c15b7a74009a0d59215d226b4aa699d19eaad6fbba430e393d922a1351ee524c0f408d0accc58a8b1851b95c6e9f0e63bda8564a645094a50d72798bf03526c7ea9653da48e2c1a58de6e0927a3a325c6f8d0cb5b2562ba33c8b'
|| '216fc632dee0c664897894a87d5998558118f063364c1cb876c9c67996466a583b72d7d6b9dda7ac1f6d7357a43411c3e802cd1437875da0b2d8a874a4beec89ba4d868682bc35a4e2e1866d0cb6faca264d4606726c2389cd939c64a28ace242a09e584'
|| '01c30ccb888a3993519e2696b5c5c0a16882bb22ffc0c9e50e764e0a03c0aa5d3dc7fc2f9a60dc9d6344998c0e292ce16dfa312427b9c3b0e4b4d6d08d0bc20332315a8cf286ccd63962fca7d9b8471f7dd4a1704a6f197b873e3a4c3b7166a642d78e9e'
|| '3899cfa17ef45708431be79293eb5b7e346fc9416f7dd1c22419fc6877393f31a92ff9cb8c9eb2eb2907d4941791325ec4803d890eb063d18760eb2463cef051f0b218a731c9d098a01c7050dbf59125c31ffcc679b73c67e368b16ebdb42d60ddda6ed2'
|| 'ad2c66328c6c254366e649641628143146b020d4948da73932420e5ba8c2fb89b2f132cee3a5943716533eb244bbc640e0e2e178d9e221d7181caaaa7c38c8e2e1c8a6c35da11a4e87970d9b346ee8b439e292fa3016cf214a9b83a334acd2d648c4f170'
|| '39884702aa8f0c2ff9d788ce864766749b916c64e9b0ceeb8f7657e82bcfd9d63ec1d0072215f7bcb3cec2aa82e85fff1ae64c8752542a378ca93f0e7ef56a34bc88ecc83f878746f24ab9ee826838882a8dc0949db34c5966b18f00076d48c171015f2a'
|| '58cb624d58b09713f8e396852385636289898da1d8596a6972b1e6fab2a4b52c8dca43838e070799970d07e1e070102c7ba2190f2c01e56165a09ed332d5dd37e47a7a861e4d92e165c423756546121dd61352a92cbe4e2615fa5af516d956cd5b352d6d'
|| '97130a978136f63dd26ab1d6c6ca42267d8b3c9d501c88b8d1a42808493655edb247fabaab87f67597df10e8e63eb36656fe23e291d755d4c81b743cb87f448d3d233bb0dbb432ed3abd42cf2fa97cd7676eddf71f3366f45e2d3cd78a18960b3beed4ed'
|| 'c823f289031304110561c841a0dd017bbe3e9b834f7786e21bf192b554b175115e387aba6a686e49dab6c741114c8ab0e7938513a2d8a05c2d5fbca59ee89a6599e4b109034685096f6302279b9ab4439745bda21fc55844f5ff67ef3c00fc28aa3ffede'
|| 'cc965fb9924a00011101151454c08e123a48878412ba4290a694040581c3bf8a1d151b288a60252a086217b06005959e0822084220e5eaaf6c9999fff7ed2f975c92bb4b484248c26cf6edce4e7df399f676f6ee42c4101510162fca9234d799ce68c811'
|| '450a357462583a8d3e29a27067f45f458e441cdcac88a47f17a2643ab0c4128e821d1b1442231e58871456e211ea216c4cc147b88e98c96a0628c51c0621f5f4f4142f3df28223dc2c16a1102f0045f660c50c3551a7b85c985885f7aa5cae9e3e3dfbf7'
|| '1f6f7cf6f1bfdff49b63def1f6699b4fac4ea746cf3f753ed008397561c0986e42ea1fa85306bb8751b622066f5a742872806e4993539acaed1d95f90b7bcebbfd9e7f6c0458507251b4656e6c156c9025130133a23a450dbc8bc98f4729cd94c2288e43'
|| '4da558bbeede678e2b45f99b03533b624c9c1fdaa692c327b4aba99d557754681b477756e88409eda5d72b93cdd42ec73760f44b642f0d5e748365ca07ba657cd6ce63b36d80731812067d173d8a0c7424d06470b54c40e688b0fe68652952345fb9e60c'
|| '4afbf7dd644265f7d0f4ee3ea694ef510a1b07e045f67526e97dcdf8b678c74035763479e3a3a1e61e855d552ae6762a0e555c975c506f76d60996259ecbb8ac31ecd0aa455c071744a23033e9458625e16086c2b8e73986eae87f128a1c66911276fb08'
|| '7525621a3c30a889d0ee8b9f119342c54fe614434200001000494441546db2c992488381ab71ef0b7aa0ad61965c17f161968756a6cc4ccc10b40bb123e50acd5a816be9ca3269a1ac47fe78d3bf2ffdedf72f2f85f93e49ff339fcc9b0b9e6c2f53e6f2'
|| '061ace61a469a8a8a023d089be78e120873660980990244f1099287741a8a2ea3b07123ae4957b1c5a6c1623fb75ee5cb68fae730aaeaa427996613a6796f4cc5c7430718f24cb4e54f28cbe4801065db51ce30dd5fddc64b5f75adb382be0fa99da35ce'
|| 'c44ec25991abbfef2d3b6e7bfc2e3bbcfcf82d27759cfcaa976ff4eeedb7d9f8ddaf78e9c49377d9e165277596ec256d41767195d38b625bfb4064ea1785ae7e4945a51faa86c905afdc7cdce955d37366857acfdc66b38e33defea6ed4eafeac67b5ebb'
|| 'dd4ba6b797b3995b4d98f0f0d5575f8d1eb6447346dfc393bbf2f39fa7859a7eb2c55bdff0deb6ed5e7676dbebb63b6bdcce3b9c6e369f70413eb1b3ab4fab4b6ace7c9875f0c3b85c1e5058e40d3e6bb153c4a431c9a7247514d1f041beb85221347868'
|| '45587a29b706d39b2383c521215bcf43fe6430aefd9c794a9da5b6d8e2b4093bbdeed4056d6de7747754df3baf5c39b33666ec99cf10bf77611c9ffb34a919ffc9d2733a5ef3ea33cadb6e7bc698d7bce68c7a47c7075c5bc71db912d244cc5c082d3a98'
|| '977ec68448c3490e2348c4622d664b2a7e9e76ac16a935ec2d4a0953ac750abb08324993d2d0950b66557c6e15e3c16261c9b0031eb06d2c7ce67f8f065be47fb9fba757ffe5f7b3aef8ebdf7ff6b53ffff357dfbcf3be3bbefeeb7ffce2aa7bfefad3af'
|| 'feeb4fb77c61f69d377f79ceddbfbc76f61d375ff3c849874eee19b6f0613c1d2626315cd2148a912a6230a385c194e419ac0c76bb0c0c9b221097ed76d8f2962ced9f4d36758489ccd814fd23a1002f2286b8a80f73488e022c9c9ab04e112bb88d416a'
|| '2289c78c3aa33db0e09066e62260980ba64ac242873c4cd1ff14f26ff50222869ea4509e522487c21d5b492a0eb9e5219e10e4ef9acdba55d27909f60cb472ce386686a00aec10cb16e2a089439e78689d70cb734068a896cf72d7970e6c8c1cac75ce15'
|| 'fd5fee839186bac50f91c8627c5c7619a124f15973f2ed6f7fc7e578291c3b762cda2325d40f5f3b629467a981cfd9524b696b293108b5cbb3f21ad101e538d939fdd38fbffc9d37bdf6e507bf7cb3099f253b704fdaec6ba469dde9087d00bd4153eb9f'
|| 'c29d59518b38918116393135f294e36ae5e5d8343df03d1ff872f1cb6aa2ebb2a203820dc640e9d0d720f2c48cfee1a81cb7ea4b1843d624b460e1bc745ca5f4c83f7ffeb9bfdd77c7976ffae7ed57fdf4b03d37ffe518b7d92f8397f32f26bd7cf39f4f'
|| 'daaae3d6f36efae81ce2c693ec52ad307ba177123247d10ed23ab5d685c3a19358190f59c634abf05a2b97a451666b5c8036c45d8a5424fd5f44a1ef33b378528eb60e0b46e9635bbd7ac7bbeefac5357ffdfbeddfb9fbce9f5e75d7a1bb6ef5dbbb7f79'
|| 'f5ec7b6ffffa9c3b6fb9e281fbe08ec8ccb5a699495f1561eb50752607ae643571d1504c28836d6e9600a1e58f6677939c23cef3dcc98ba7193ae6096d0e6e8c71db6209d2a9711b4f9ab47c46437c5067aed797fe4332a2a74491f546eef29c1bc33633'
|| '7ad3a7c7b64048c01a9071348e142bc641224e717117b7642f655b1877f28cb9cd72604db2353abc04be003295d9fce3b6ef3c7ef667cff9e02bb6ddec2467fa6f8cc2ec6985595411cbe823461f2ee651695c76040f7ccd0849da25c5baef94260ae2b8'
|| 'bb6fe0b8a469b7ebea728a88d6b943ad731aad21859456e84f45af1b3d4769171134ac2a1a55e18d43497b925c14169ba43ec059b3fec826958e5bdefad2493fdaf5e5bbfc68d76df50f37dbeeb53fd8f9a55b7ee73b5f9cf1e3ef437e725dd70f6efaea'
|| '453788fce8aa0b7ef0c3afccfce18e3b6e76f52b5e39e96bdb6fbfc93776dea2f39b3bbfb47aed0edb6ffcf5576dbdd957dfb4e5846b6ffadafbbff5d79f7fe9ba7b7f73cd376ffffec7afbbe6f253affffd4d9ffbd60fbff6a1efeef4a6ad6e9e35eb8a'
|| '8534c271f69557269ffaebafbf73d0573f79ed513ff8da37a6cefaeab5fb7df70bdfda62cf5dbe3e4f055fab6eff92ab695cfb37fb9dfd6dbd6906180645a0430a7544a520a658455245d4bc98a188a5232f53964c401ab3a1514419c26d1050cd9a5a3c'
|| '76ecad9b1fb2efb7161eb9ffb7a6fde6e6efedf79d6b66bdeea03daf9ff8b249df3ef3c13f7df7dd0ffee13beffad75fbe35e1b55b5e37777cf0f5fad403ae9d7ad3f7ae3fe4c7dfba6eaf1bbf795df096575cf798cdfe96689da3a150766b5290e21d66'
|| 'c041197c96fb70a2b52ed25a67c958a3a36ccd2ccac3953592df98491bf1405fbf2d26ecdc15fa489d309991f8495d4c966171c55291a53c76ec1875c19e7b0af491b25c2d7fad038aa2089fd1e2221fd14561819307694f2c2ef0628a0345bd1d4f6af1'
|| 'ef3a63eac0cbb67cc91dce26b0270cbc6c9187e82e424e61120fe0af48a30f6151413d1516798569d1c09f48dac291212ceecca482071f9cc8b4cc217e713552682f0e82808b3ec70e797121ade88a9c65b2c4785414c79530a9754778587c6649b24029'
|| '7adc38fb5466cdb3499ecf4b6cbe2027d76f356329835eac0a53c422158636a16224fd1871c829c60763e88fb0e1ce9eb640a11e54d47d4884659fa5ce121c8691bbf4d235bf681d7df4d1a87fec5a3b8625615b18a7444afcc1c8495d8a82e162b64d69'
|| '245a93c7373ef3c1276eb9f6231fdc6e9bcd4e4ed2de5b1d3ef1e42e255ab419ce4e61cea4622e211cc2da9229fe113335d3b49a1bbbaf4b9a15042f77264982116f73566c9879a9f0c17e9b274dd43b91eca8b3ad42bdf59ea522ca8f35dd7147577e37'
|| '5ee0efb8b6abf9ebab3fde2b19695bc36e7ad3b24b414c7a822549c84e42d13fb058633c481f661c8ac340d314095b3bd251ad696655fc470ed2df2c4131f0842e8502728fe3882ad5123648886ca3e97e76e559805f041717a97be11872d9689371c214'
|| '3ec80f572226671539e42d773221110683c9ac2b45654ba31c9509559725292b0c388c5992bb31685f888c0711492e738e8c87208a78ee33cf88d7b0027dd5bc79f35af305b494f4221279c9bd6825c409390c037990e035260b09cb2a030744180f1522'
|| 'b55439d0c9a559d29ae4960a59fb0fd377de39fbd157bb7e7dca2947bd2b54cdcbf2acfe98c972740c5768cd5089317732b41531c5fb86c25c8eb9035d21ae54a8d2defe3215c65b6d72c0dd1ad1d7b97369faeb9c7aaba6d0dd77df1d386bab1820a81f'
|| 'cec16c64b61c742fba33ee22b80d735a0c40226c55d0f8b19d76bb838e18b81613ded5574fcf64f7f267579e9dc8f33009177b7dfd1317f4cffa52d780c8f5d77faa2622ee5957bfbff7eaabbbeaad88ad29b2e55e72bdb2abab6fc9d3cabb26777535df'
|| '7ff7af7ba7ce9a35b0e55b76e8e3ce8e662d4bad545f2694244b8b4f81320916b962a262882a043eb8e34a123fcd130aa388140c18f1134d318973a9da19ed76e9a506138c157f11949ba34cc34026cf7297e7ae3beec887c693b037bee32095b75542ab'
|| '98644210bf15c9e2828644c484512cd472d75a65a5a8920f097ede9dd0ddbdeed5dba571a56ca300133d2659ce2d16b9ac283bb319de5635c55199d266861dc5d8e4f566f6e094298e9e87a3fc920595344b952c1a84c9498a60bc472b94268cac051ead'
|| '5cb95ccac78ea936dfbcd9de98be88baba9cea59d0fd4f187b99f48b6613bb23302b5218d38443fa8241dd72ecb0862ac0b8c0b8b28ea232263b6b294953320e2d84bea3d15982a834963ae67520e952a7fcf2d3b6dbbc3c2995a2cce0331f33e645465e'
|| '88c5645b860df245a392c38e6eda6c1023e7b83a76a985589be4eeaa369fd7b6ff632aebfb84b3fd9fa2bcf95932e98fc89a671c1954d721572207e5f184bb230b37e1a39725edb40ac3abeeba2b2c222d7389abdd2e10730189d9ba222d5be4c5ad888b'
|| 'd0160fce2253a0b8ec8e3b5099c26b8d5c50013567f68361ff403f340d29030b9444a55209065a0b073ba240c6a6d26883dc3a55cad748e1cb64827e6e8fdcfd35f70626f974d2bfe037286d20a01c6d93130918b8689903fa936526d691c626db4bfed7'
|| '3d6fd83f0f0503c5da34eb4716b946850256c4cc456e404ef57a8de238a6f6f60e7cce6f12fa275e294c07f2e722d20897adeebe1bdf615c19c1451fc7bd309ee58eb4685343e827f248e86c44363779231f7890e0ddf27ddeaf8de6929fad5c5c18788a'
|| '7ea827c97c6d300e0c0c8f3c6dd2cb5eb67993089068e4e3861b9cde64e246d2afd9a17f38cba8ab6b192d78564552264bc0a7031e6834e22e8cffc27b98cb1e6f9b9c6a451958719ee7455eb9b3e87778ff41664a29b22888755c84453aecf8fb9df72f'
|| 'f512b974b6ef506dd532056863b6adb185e4455a8987dcd04ea29da390add974e38d93edb6c36424816b486cd6d0a841c962b5cac18721041eac1cb15873b22ec9bca9025c43ee6c1b5bbef3ea9fa0c2b4568fabaebaa572cd8f7fdc7ec30d3794218be7'
|| '9733a64e1e1837aee3db79bdfb53361bf83719cc9398db8527154cd1b668f13cb3148532048874105133c928cd5da8a2d2ab37a54dc3b55a99952c0c5d6a2563ae47d1eebefb69bc5c95c740e5562362a12434109e179d526d865b04379c8c794886faa0'
|| '3865e06b218ab40e905a9baba7efdcb234e0bbbe9c6ffecc679af3b2664f502d1b99489a0e5508985813966d4b86b935396150b261544bd810fc5a425140f5ac4116064484b811a6a62a269ff9bd0bdb664d9dda8a8c54cff57cfab147a228371566cc9b'
|| '2816773026081722ed408b0ec74c22ccbcc88710a7258313372646478a9b2fd9667c7d71a4b5e438ea88a9b5920a13057e010c34d95d0f3413565ab28c491c131d7624b0d35185b11ae7c6063d5dccf6f9502f4983f64a540e221592188f8c76758e2908'
|| 'f0ed0fbac95d43b7de815ef3caed5fd53375eaab53d1e38107a672cfc2858f9051ffc9126888f8063b218cbe62a17fe61c8007a491af2c98015bd2902c4bd036080a4362f40b8b05ca2091e578c23d0f3d3841f21e2a53a74e3587efb7e7c266adbb075f'
|| '9b9d53d08b30d7232f82014f3625853b560cf832ca60c26298ff62d615dd34e4d8edf59bfd67b74377fee151bbbdfd6b071ef6ea2f1f76e8de5f78c32bb7f842c8c94ddae6cf5266908f2b84ad23f43252c4c82fa08023d214923341f9bb1fff7a4cc31c'
|| '775c7b6db31470d39a8c1c267bb5541c458e89987121a2506bc5c465fad74084c73576ce9a358b7ffbdbdfebb672951df488a288b4d6d448311e510a33130a26bbc85050516836a9ccefa3d53c6ebffdf660ca9473965a0425cb2953a6d8338e38e4bec9'
|| '3bbdeab2a8b1f0db65db58c0b055308b9082220a6dc9e8273276b50223a7c0bd84a4253214561ffef76393f072aae0b1d43979f2e4fcf0430eefce9a492ead6d1dba24fa439ac100758674a429b3063bae3905aa4a8a22552e4593f0957db9bc8666fccd'
|| '6ffe5195a26ad5dac02855229636c71850ce92fc033eb41d51a8f084976f6bd2c671a71c39fff91a9b43751b74b76fa51bcc9c12faa8f43327fd9f1cb859e8a5c961fc66e8cb845aeb20e28913c7f70fa61de9fee083d78677dff58f989c467330c97825'
|| '67311672e40bb6680d8331edb0aee9b0420b7beb6d7ff9cbd98f2f7c070000100049444154e148f9bde7f8697558f73dc6a414869a086d43380cf2c440228bf924879e696228d0b1536179fcb7bf778bfc503a622d7f76754dce3bdbab2e624b78bb20a8'
|| '5244b2a837a19d4502ac53914d2834cd74a7d76e3720f34611690d5dbef5fd9f9583b0d2911bedc805c0a3c8a26f58366494a10c75731c484f23b201d92c1cf3e5effe708d8eef155545c6cad5d75d37e1a31ffefa98ae2b669567cd7a10f097a4fac575'
|| '9fac9f79ee61dfa4acfb5265eaf7b9bc41915614406f6770d725d21c929271c91a6b8fa152dc86bbd25134e695b7fcfa9611db9c56fe58e331d51acf711dc8b036b681e148067d6c186d7818bf65bdec628fdc1852414449a3b15487581c613d7034028c'
|| '392276980432d4677032d1984c302d602a5098185a425848885add42165ed2189348c7cca459118630a58dcc36d3cc4c99356b09287a6e47398a31571a8359b3488887e23ed245742926ad65228891255e48cf44acfef5d453b8d35a3dc68f1f8f0533a1'
|| '1cc681728449418a77d086481883bc7860d22334842edccfd72544e3dadc02172621ecae685978d06ee083f22d2624bc6c29e67225a6b6b6f26235600099b154feaf72fc554d5c37d82195dda9c511c4a158ae85487e048341eaa6c28014078b7f54016d'
|| 'e2b2dcd063b31f0fba5cd1a18a348397dc36f3721ce7880720aae87fad304b584249f2241cec70b18e6c6ab193dbb5a47078cb2275e5d96727f2738f579c7b6ee38a73a736f6dc696c3dd62e499b7587b9998bfc11976182482970a29f13314b56ec1ca9'
|| '3ceaad482934dca15859490b1e4382e123c9e103c8b8ca897888db516b8c9897c47aae224660b5544db32cb3628c4affcaf3b4d829ad56ab246da05022630195bc8db14aeea309d2f09473ce297f063b2f124f16be13bbba4aa75ef0b1ced3bbbeb8f17b'
|| 'babeb4d5e7bffbeb37cdfedf93affdd6b77e5e913883c2cc6ec68ce36bd75d79d1ddef78dbce1f4d1b0baf8f43ee77e807a21bf22ed832c88a5bab107dc2115384bec7edec822dbaba2e7583f90dbdbfe94d6f31a530c20e70137d0286018cf04aa54228'
|| '1202e0e87b0a8bab521129f435986bc1d0f4c3b9b7d9666bf4779b3babad731a5154d1b5d0827013a171294b528cdb94421d50a95cb2afdf7ee761f5a3e7edd89a9803414b4a11e60e264532d3419c431893b4bd62e88f6765ada3151ce3c64d7226c973'
|| '66ed68d1f0937e821a535177cce7e2968cd2ccb8308cb2679f4dec88d98e9f40266f1a2849799a414f45e296f83206e467d703ac9151a94c49337381c65b44ee22f401349cc45a5e6c96068dfa00f130d5519811087d4a24491a949bfac8ba2d9ff50a7d'
|| '44af7bff717f20c6be730c0ca80f382948c145813d8049dd9af8baa56ce0940e5c39c6acb2c2dc572e828cbbdd0e3971cc5d8bbfd448698ec5ffd453af0a4fedbaaaf2cb7be64ea8ebca961d6336da2ab503f9ac595dd9d0dcd106eedca9531b174f3fed'
|| '8769a3fbc36d95e08146ad9764de93b1932469115ddac7603cc918c55c82f0582deceeddf2b6dffe392a22ac6317b58ee9b346d4195b9be8d0d3b03ce3ba9a3986a14cac1926cb44588d38c856b398e735b9c932659d451f66c280c402b1e2315e5416f8'
|| '4285c910da49badc1ac20c8f4e1db88d36db2c070cc440e02a9c26c6bba8c9912de64db4161c856e8377c952dc83f741b73c2f2b1226428e786cf7a6506bd918cff373855034ea818513b317311638593b1c301b6348c45979b0644dae02cd82f779512a'
|| 'd1a993f2b4d6c5c22113944c4a89fca204fab2189a12dea827dcd75f5b8ad55e7b5d5343b29f6569e35fe572999af884cfccc8a7951711ea502c682dd51d964f8595d4a26ec25fca626618229943f9799e372d5dd68a3bf46a6c041cce351a49d1e6bc28'
|| '90192e9145cf16548b3c155b4cd66e91f7a8b7b49e49fd25ae8302c48c3c1504a9180b8d08710e7f4bacac89e33e898bd0654e3c260936dd610cd8519a0b4382c815e3ca22c91a3d99d9bde5ed6f838e62382b1977205ef0a514bb8809764c15d6545e34'
|| '7ea02acf9bb77dabb2b4fcb1db94d3db763beccc3d1fba6bfe093f99f5878bdef4ce777fed3bbfbeffe63ffe6af6af7ef5bb7b7f7ddb1dfffcf9af6fffd38ffe7eefc35fae37ed3b1f7d667e05edba5c7ea2d7d51f7fdf7f7779fdabbfd24c061eb3d638'
|| 'e90752a2c5ae32493f91874512452157dbdae357befa95d83987c28bfc87dea4bfc9cfcd8a5f841de10c2f4583cfe22722652c124c66b01cc47314d978e32d9c33d658672dea51f4b5a1d1c54fc603fa6ae1dd6c346d47473c627f28223d0f17b45f5126'
|| 'b892881421ba0dbd4bbd11285e2b94387ec2e6ce8a11b9c23ea934112b9d6fb555f72871e71361c692b5d0dac168aa5847c44895b6137d65be0842f86327b649098d76ccefee0ea2b0440e71c959721066220c25f41e8c27291012053107140e163a5a96'
|| 'cf294c7495612dda621a40f9a690c14c1c029d0c281d5258c2f8b3413e1044453b0dc6599dfb8205e3c2a79fee7dc747aefcd1a9dbbf6ddaffbd768ff75cbdd59b4fbce1da9f3f72eb1d73fefc8bdb6efbd32f9f5dd0bcd9aaf873f3e6f5bc77a34d5f5a'
|| '4279c3967fd249939befbf64e64fba173cfdd96ab5f24c8eaf57cc4c0af39ec37c9d992629b44b1869b22ea7280ea952699b94777757691d3cd0d5d641ad5653a5fefe86b3ce1a74f0d5eecc0e13be2ce2acb5bcc560d8aca6722f4072cb56aae198191d'
|| '55616e6b55c32e9e6068d843c1570c1aace5148621698d194c2bca351b17aa1cc1ab7c6603b09389240fbc13bb229f651b8b993151b4c28a08c35ca40eccadfa1066f7eeb14f8d9e60983c56d76b60de7ca7c3a060ab942267a1378430a93ac7243a12a6'
|| '5a8b05db821eee8276758b1d36bd0ec2c240281adc39126354da4d167a6626694f59f0f1cc71a9b4941e5d5d6ce328a98d1d53fd2b99dc2862ec2c2a6a1d82d5a116f2e4c8a16e523f724cf82641529ed45d6946d2cca12d8cd2a1bdf45272b4cca195e2'
|| '2cb31caa08250c0d6c95e5e05be04390b073d6593857783efdf4b62e8e3575b677146d21099c5c8608ec3c2a441956ecd4fc5275d9288b63875834173fc0c18cbae2bef8c4ce8a280604c823707d636bb82f0e5d238e2db77a798e05d4a4b985511a9152'
|| '01a1439126a65288679468b12b4dd69016f8a394faec33cf6cf39f27e77fa66675d7333dcdf70e64fab8b83c695f1d4d7c4ba56db39d2c577764ddbe4314b66f6b391a6ba2a0d52023e4b9f5d8c6c349b33107548cc6dca0d03b6004123317929b94e238'
|| '2cfa5ca3510fda2a6d787d1b3eb381663f8761882e1414f1a59e782e224bdf2a1c4b2e168a61cb7f89c7882e5d848012153ad132476672726840a5c3822ddec39689f1fc3e8e5f38209d1b552c542c0ac343716766e8d6f22ffc5ccb5d048e7279fae9b1'
|| 'ac992d5eca1625e0e56233b7c030634ec81337d27fb72b09e72f20b0c158455c349078e159915b344803a549d6488b7e18068133796ac79461c8153187bfe4293e928b76d82975580108c693088a589200edc298cfe879304a2bd53627f3202a81f16408'
|| '4b076449d1832ee16e9da5246bda283132dc078356eb9e8c5fa8b52ebffd817fffef6217769e6754f5f86ae7c68754c66cbc972a77bc236a1bf396b8daf986b8dcf11a1dc65b56e38e60b402a71fb873fd8299e7ff354d06ee2b9522d768d4485e16e238'
|| '4232472cef821a6dbde8650ff5aa943bda47fc110b245a6be7b205a9653d369467c6360881fc9aa88f4c8e599a8b51ead6447e6b3b0fad6392c12e3864521111b7c8b2ba303cc408953e0c272924d4aad54d7218b14e31c15a710369ba5a03b49e36d9c1'
|| '28401952246e4b4ee6255ecc0cdd5bb224c61217331346b78833ce996d37dd74edb751a54c4e6145061b8b8503732911294cdc81e885bb2aee0e932f666c72016607c4783e4e4381d14a1b2c4824061d3317e5cbb388ec3c964a25eaeeeee63ffde18f9a'
|| '9639dada82bebe9ef9b7f5f52ca8b757cbc408578ea8587fb070a0cd5aee22845106511044c4cc2493bcf4a9b81c92c932536f0ee448bedc29e59bcc71184692fd52e145398b7c502c610f850cb5882ef21ef506e3471993a9415d88a023da82d4605525'
|| '57075fa7149b90e8491ae9d061e0248c99a101431722e696ca4c7ab1db294cf94caaa3bbda0aa43577a4f586cb9cb33a889c8136624431336905415fc31c87daa15871dbd139e9b8d2c151dbcbdac66d3669200bdb32d516196ed796da95a12ae75421cb'
|| '25d6515551540aec40ce34ca81dd6b3b766cc71ccc8fb9c1e741071d348c5322bcb460216706338b16847f1445cae6b63c5276015eea9819d591b4ae780996fc987931676626a5143db783d1d08a710c9bcca1c3c938914056e4a46f8a7b6dc9539b743b'
|| 'cdcaa05e6e591de5b9c59330ce6c2186d0dc2b506e13e4a982806128f2b25125cfc57e18cf8162126be781071e582eee60bc09e38972bc501b7440a510db2952ac492b4551105063a0466c1d55cb315e281246961c45210fa61fee6e516a824fe3c38511'
|| 'a3a3236fc78a9224b3918ae0316ccc55f66c341a1468e96e196a6351a45b2c049fa25f109371b630b8396086b13d6a9d9e8b32d5de0e97b0ae446d63c7441de3cb75aba394a200e34f672650c6459c43fa079ab049cb654d2a5a51fe93dacaf36c963dd9'
|| '6cd4f0d29f51a35923837fd894a2246fa01e1976490362a509ec239ba9ce15e5f94284ab17a2d0b551a6c9adc2e1d644593239c6516c91d71ac90ff9acd5330e34290cf0c1c9570a973a61568113931d869a85e061a99351db3808899929cf73caf09645'
|| '92974c386538968afddc1e4c986826cc36ce0d53321565322f1dc4cc8bfd995b6ec2c1cca4308985acf3790f3c00ad69ad1e15ecffb0d4060b3233a36c11452c860ba4c5dd92234b122f62f5bce92813a795ad4518033016884515a2828f306a622b4876'
|| '4f274ddac8edb4f3f23f3fb7d7ebb7a88d6b2fff776c7be5d1fe9e6e5aa2a985f6c8080b99286f4911398878395c505ec08a1893b883c04ca3ed5f8d0d37712078e8d9485259de527cbeb7e22f65b0e451e4c7247d71b0570458f490b592782b924d36f9'
|| '178701564d65158c204cc071911711537114f9139e6ca127cad434ca516f368897d3df891f2dca91145660b42f1b67745fb53ce84d44a364fc5c8282804ae52a10385941519e227435ca9326a1ad0b3f61c4a4658cf2c48923f7ff4662631db5c5fd8d9c'
|| '2a9d132977254a2d5e2038a2cc280aa30a89b1609556a5b814e7016b5ac1b1f1461bcf45f9264d92226620bf08e3c0c83a8aa1bbf439913449f5dd77df5d81211b141187b9e0a5172f1406534c44e05ecc379256dc7217113792322ccd15b26e6bfb2f6b'
|| 'd6189d8083440e7ae1b6f894bca20865e9908cc1a831e811d45c1cbe361c9b62779f95766058d4795047d10dfd6ab15fe12f7d5169d8a5a36bf6f4d39166c5a10a0296b124b107ef444b0f2529476b1d8df6631f44134853e8242e29266907d18d1c93c9'
|| '1d15ba131546333bc35a5bf5cc3373195e239e954a471e606d91089ab8188fc8411e8998490e6626ad437c70a6357e383bc0611890428f2772845907653838c1077d170f24cc832020eb7256e4a235f933a57ad3094ab30e7beb0dee6fa614c4154a302b'
|| 'd6d39cac0aa9892f2319d856dac46e0ccbfd59b2c24fed26b6fd364f1710fa72146b3119880000100049444154282a97cb94a430be43455a6b12035beef2e21545251b8581967aae6b821658d7545a7d7db6de9a2837996166f4b2d5cb0f6f9b8401e8da'
|| '3adad5558b7f2879f5f25caba967cd5226cf43b0608749592614b8a54e45476de9628bdb9289ab782c2e699a92c36719e9cc611c930e234ab044a6c6e6458455bc4caa6e44d638059d448a0900eec5b9895b44741d2a8b230c71483ca997d281cc666b7d'
|| 'a0fde68e3fc5e4309368450c31e0cc0a93007484b3608d599794b605f38c4d0c9d4557c458b3a7ce74863e9b13b7cad2988c727c46154354294511166129b1d168aa850bbb63f94d6b791e944b2fbdd4bd66bb973da39cf95da494614cda8c4085bbe429'
|| '6fddcc4ccc8c2a6bd2c408c55c8e8a866148ccf0c7e4aac8357679ed9b1b45e03297fbee7fd086ba94596c81820342a5ffa9222d33f273aaf0433025781162c5e5bd8f3bbf02cf51cf6db7ddd6bdf2955b539ee72ac99ad8b54917c77745e7967c913fc9'
|| '9d14b3eddf67fbed97fae581c1045d5d4e056852a222eea0f7923b1664790052f4dd1c1c9ceb18bb667fd149f27ff4d147511f839ddf1c8b0a916645c2592b4531c623c9a158aec44af39c5e6c83174fcb5f02ad38cd721d8425eaef039fcc621fc551ce'
|| '86ac26326c49da37b7192759c36dff9ad799e57359e2237d276f9acc8180823e1222edc9cc34f8de252f41847c154c5186b18238cb01451afec7ddf745954aa508b3e48a31d35695bf28265e224889931d213bbc75e5a66f0aba1d8d7a6c03cdb0423ba7'
|| '5106dc6eb1304347486a5a55d4182771a5acfff8fbbf47a366b986037b3be685e4ac666ee923d933b3dc0a06d6dae2cecca4d0614dd60c6905474747152d8aa14b32ae468f9c629cb076e96ebb8d1cf9b65fde1ae840c541103a19474a69f4c9bcc8d882'
|| '5f292a152fafcd7a83d03e9ca5b0a03aaa4d663c15b196be48bf295565382b8c7974bc21c1c530c533d29263a6300ad5e34ffe4fe64b05ef357232f47acbae6fceea8d01c34c4be5eb308f110eb98bf636cf284b1395349bf6ed93dfd0ea2c085fddb3ad'
|| 'd670cdac69c78e1f438dbc494dccd11af3a7fc893da977513efa24768a49eb10767eb8c2c6ec1e685a479c8521e2620eededed25857129023fb0666a36526ac20836c6d934b71895ab5b93359f7ea9065999ecd78738fbedb75fe6ace9750e23663985dd'
|| '723ea37948636aadddc2050ba29b3ff38375f2673046d3ff01229de4691b31614e63425d88998b898e5670c8a054c4c4cca4f1cf5a5b2cf439b0768e19b7d49fe8a1e7786c3e7193144a14bf562903d052ab5dc42d325276cc2d7d985b7719701297e580'
|| 'f1f2bf6a31db89d75a11e8cad77ee3db1d58dcda600c16ace0b798731004855b6b2eee98bd75336d76dcb186ffa6252d3a767bed983eb4b1111d9a4983c418154354fab1b8454779536e369bfa8107eeeff8ed6f1f941fa05f949a447fb7ff15ef7fa231'
|| 'd0731b99b41b6f0ec4b01ea938ac84932c1c8e54e1e31c160e4ca69a15e59858d9192c24ca993c9f9f6d9a0cdb477ef5cb9f2b93a5164695fc3440914febc2c0d3ca97161d198cd272a932de36d3f18bbc46bcc99f167aeb9bdf9cc471003d69b1014e98'
|| 'a08998083a33dcece07298adad9bdbd5d5d55a5d113af4bce38e9322674c197e0e6b18a17b1582e7c527c355185f30ba8240d7ce9932a509af35764237f5873ffe2e6ea4896e6b6b2bf26de0b323611c4afbe66946d2ffa50d9835c55104cb41b7d30807'
|| 'dabe01e62ce9a43f48df0405b26408ddb4f853530aef754188b6b459f3c8c30e6ba0de6e84ece8faebff5afedfff9e186fd34cc9ae8ce862b39c8497b873f48730d4858e28db6cb4d1a41a5e7a967b09b8ec32e26bbf794d394d530ea388443769773c17'
|| '454b5d0745e620486e9dfb1f74b34584112ee5f2d6c6122f405a86d0a00c4647faa2ac2088081b53ce6636faeef7be3f06f1d4609ce7fb9ece7bb692656919652ed671b04cf8153a8b9ec213cfa6561b687584c148c3dcfbfa1e4cacb1f82091208943eb'
|| 'b69ab0356e91c02d5dbdf1e3c777a3af59840c7b7ee6f35fc42e9d1e033d1cd8a37d5beb079e49fa50bd5e2fda186300eb43935293cc7bd31bdfd03f6c66f0fccc777f1b2d98bf40b30e49c622bc869c960a3d19a34b69d74cb2e09ffffc67c795575e19'
|| '0e89b4dacee9271fdb0c14d791110a92b71b61523809d088c4bcc35cc6ce62c75fa928540b8f3be0d406e2afa1f3e9a68e74b3561f703a5024ed6b5c8ef91a062abe6695f06e99a769a14b9e99b0b3ad7d85734bf7538f86815311c68dc31a40e5529514'
|| '07d4a82784f147a5282ee6c4300c290a63abb1a6afa1caacd16cd41acd6dddc94c1612bcc4999646583488861f73d201455a115b576626662e1e9819032db5187c2e8c4aadd15d84ac3f97380cb1439229e98cd239b19344589c48eecc5cd4551612113c'
|| 'e01ceac7c5c0c8322c80c418ab4e26b9a0661bbc3a045ca5ea301265b0308ea20cd14df21c7c1ebc177e203f388189bf88823e4518b754c18cd97288e75a14b044d1463173510f9960c4505098fc07277183c94de6800093817225336fde3cd4e8f95132'
|| 'cb13964949f41049f069559e45177996b62c952a8c41a286d340fe4bbb90f327a280ffa5d0da61a48959ea0691150389243f1937cc5cf423c2f892fc118489158ba1e27c3b4262f158465eff9a37d6a3281e40ffb3a2cfa04834c953c4902387d6641d50'
|| '7f3dadf6d4d30ef8c347628d2c77fee94f71334d23e4c952ef34c92980c595c3ea309008bb3a26a742676bdd888bccc4896339c31e20c36a133d5076d1b672977e2a226e87854b1809532e06d0c8ba3dc710da6ebbedb02686aa548a85295918a395b62a'
|| '0c284b5996140695e84030487510112c309b3b6c928d509072789d4c1b5489b0be630788208ec02774489b5010022f3b4ab28483282cd54d3d1a21abc2bbbfd480691fb639f40ed14d3c07fb85f0411b2c6226f3b0b32fdf6acb268fc0a81cb7e5ceb275'
|| 'aed53692765024afc17c915edace19935a296f3499b71b3970923ea6443f6125790ea6113f11c91ffe2e67ace895400f86af8d3b76ad1c070aaa39820e24f5149da46ca9abf45d71e7ad1f9f32ca05569e572488efcae50a5a066dba4c6419c2025aca41'
|| 'c184f79061e781c164a1667ce3616772691d42dfcb8af543d2864a934244877120f955ab558271dfdc73df03a4d111b2fc99c70b301d722ef5d32a42bd8342e4795016a7029b52a582af3aedcb576471a45573180c70b060a7b8e024654b4e521f110c3e'
|| '62cc6b849e814a39da5e42d79c384c4a28d30943d02587977f8df1578e43324993b08f819774a240abd2fc85dd9baca8649b05010664e0f0aa1f8671315f481bc90b23c616dacd149cd366469ad08f9caaad28cf17225cbd1085ae953295620c7296c572'
|| '717968f0965bc63566bfd6c3b057694c09c83119a051d17f32336f617dc4812671d769414f95ba888ee022374c46c3373fd606840b2312a3911486263c8a4eae9865e254da602aa3d53b18efc98c450a4222456e8a8b9b3c4b73c9bdf0187251704b186e'
|| '18648a06dbca929320f15eabd2d3dbebe2728cf9a0a58b459f21bc695b1811838a888e06cf1013564bcf5b3f7ae0810718e5b2b4b52cb6d2ff07198661587086bf73604f96ddb3830a2e733ffeb8a31f0b38fb0bb9cc623542364881a94c6b5de4615d4e'
|| '7090b539a4d5576401957031d09af5263df8e0838e863936da72b32693edc5e48b4cd06aa20d78f160ece225521e2ce1932e5e0ab3d89a70e783df75c1a8bb44ce397e60ce43e39c351da28bd45716c966ad4981d2d456a950036ecde863ce61a7c0f60c'
|| 'a35ee1356f5e37763002c7386851b712e712697148d38418738dc18252245c8317e1979b14ebbdb396a085528571cacc54929d149b91238566e0a20d10c9a9201470c36ab1d1c431f85258a3a459c31a9b515bb5845e60240731f48a71a4d1be715412e6'
|| '136fbef5c76387cd688827d06cec181d030ec281451e57392d2e16793b4a9b89fca5801c4ddc07cfe5ce4b2f256795b3cc5c8ce7627e427ed6b6fa8673784181c8b308fa2f3b44a7953814299643a2e22e3772c8ab70e022d938427f403490a4fefe11df'
|| '53107bcd9fc6b1157b0e393b1cb8110dea4938f045a36022fd198fcab0fc04365c2b38c330401b266e305a2b6f35f8b8f8ee9c75280300167b2de770d672845d78076ea287b481b8d179485efca4cf6077aed0b37fa097accbd5c4891b2d97cfa0c7b349'
|| '62ab6de55c8c31b430bc5bc5dbd60dcff065b479e1221a48535a306ed2e2bac07bb54f7cd9a6300ed18f1cf425428984b64095a004fa9ef814b4645c1bcb012b153f42085ceda2176710873a7399b1cea07408435acab8a28f4a6161002dac2bf57477ef'
|| '4e8491b638f5d20ee71cdf7efb9fc629154d6c6feb2ce67f89c1ac296b6645bd221d9294d5d9d9899c4c96240d6f940a245a3b17e9d28cc122ed3a4a89c3f77334f0e234e2c64054d63a57edb432d32e0e5b1f1cff9d3b17b39e120e8cc9bcd5d9998b7b'
|| 'a13f0c0025431231a4cb5b3c177772e25bc40347524863517d6626c66715c76c8af4ab787159ee8851d890f4cc3ce4698913c372f1c350b778322fa98bc9738ed374f84c24f2f3242a0718f40ce92b22524cb1b0c221ccc5ad60c34b5882193e8adb578b'
|| '1db21df19c376f7b9603f6cbe2387826693bd1639127e3eddb6192cb2b0375dc17f90eb9a5671cda5d1f58709772e933e42c9a8a49e31f9122a9873198e8b03e2a4da475ab0d64611a2c47ca929d3e1ae6d8a6a39126b5be27984c0f6345768b3654255f'
|| '11648b52502634abd5ebd4d63eb69c1b7ee7d34f0e8cc167c660982c0baf37bcf3a4498d347fa30e4be36bf804269e692325d145f2950554b8306607c8424cca23feea7d829d52f450e51c068264a458ae0507e13928954a9534834c0810458c357b09a1'
|| '2843f95c3e8b6b5db4a394803969b15b9e2d2c3e44233d8a513a7fee930b3a3baacd72a8a8ad14d2404f3711d2417bd44b635786294b7332c651b9dcf98a7bfffef0cb9067abe252c8109972c30dfaa1fb1f1f8ba85ba37b607706a0006b30ca209f105c'
|| '029487ddfb3a5e421e1f0c5fee8e3d40f83949873bf469f529942f8f8426234c646431d4c42f736e58bd8ac8432e8a95953c458678174ec9477291fe211ed61acb0ab59187b524510cc3110d2cc5893e523f710fea1b8621e945ed8eb984f1d1c24af868'
|| '72e9a597ba30080df2c308a282e5607e8463d02df73808e1b3a2b344ce187971295ebc259dc3ea20a94437464bc06895478aa332c5a558f5f52c846fe135ec05f939198fd0919c95a88a488cc1454b0233177a2b1db3b5ece44f670d9bd12a7ac22ec36e'
|| '64e62c494d04132fce495c2c5ea8a3d42f8e639b9adc245b23f2e258abe790366267fa95a54c1985b1a7210c51984f18a2306f31359b756aef6c0bc328dcffdd177e6e444bffb23beed0ff7962ee561485af6a66a986be246d12b0c25d764d0963db1011'
|| 'd3405f2f3506061686911ea075f050eba04e6b4625f0c764c3ab9b99744a2cb61ce295252eb7155d7575f35cdbe9990c0fb2282601e7b0f000101461666266b85aa783d30c197b48b7385c1393826864e278358dd214df461de604226843cb1d0ebe22cb'
|| '05c063a8bfb845444f2c2a1ac16bfd6cefe870499a63ea34a41591524cb025503107b72a5863412115b1d5f76b0000100049444154680ac372b4b0a7defed1afdfb6f90ebb4ddb4c6497bd4fdafc156f38f0653b4f9ef28aefdc72d784a79e72957be6ba'
|| 'ea5cbc0789146e3ccffcf835ed3bed7ad8263bed76e084912a39517efb9ad949bf254caa120f8f5850d2421f61158621c26147186bcca6f832279196912e66fbbe33dff30f67b37bc8a62ec4c248c4a88b5d948f258505c4129194e59850464e399a34d0'
|| '11fc483df8e044f822c232e7a9a79e9a8f193fe66fcd64e001e76cee86b4756b31589400f9c771099f938d4e53b57b330bceb9e58ff3b7eeeabaa5b228c6e2dbedfff8cf988503cd77b7754e388e7418c451b9d05522b4e19362298cc86419859aa16746'
|| 'e5523887951b76e74ed24c6876ca4b1c54738bea8bfb606da4b212097731e06a8d0476745cfae475f754a5ed06652eda4ce4f26fff64ec2e079fb4f91bf79bb6d92efb9fb8f10e7b1fb7d1eb769d32f18d7b1c3d49daf36357ddd08982d07324d3a52508'
|| '91b5b236c38ea9461ba0ed0a7d64279c99e136057307ee04932120a3077358f6fe939fdcda634df28cc3277b6243a512da8903f0c8b10806e8ab019204e04d1497dbb78a2a1d07fdf46f0f4c82e752e7e73fffd3f8b12fcd9a98523e9538dc968a9ed08a'
|| 'e2d0962d17ae78e1a83706907fe64a51d49bd71b0fc277f8d31596094ba00357a51431178fc59d59ea8a36708e989803a759e2ae8c402737523c842d0e827dee84ef628fb5e048939861a029e8c1d65ac2bd2895b9553d9937d214a4f31cb5e611eb5124'
|| '1a7261661704d2a62d8e7896f4854834e6963fca04493d6abe5147c86966349a45a67e0a028db165a06b4b4447d15bfaa4e44d56e1361f32fcd9bee9a6a8b2714ab7c2a5e5b1e743c4a8bf545bc985c842474b5a95dbc657bef5b31f6fb40be6c99df639'
|| '76937be6cead3ee55c65709c15f745cfbb4f39fe25bbec7dd4e6bbec3f65e3371e74f4a437ef3365dca9575d15d230479ea72c7a4b102c78b92d16a981225dbc0435d22ce3b0aaf9496a93f958c67421ce15e37dda595d1ddbbd75ca163bed7aec263bbc'
|| 'e5d0626cbf0ee3fb5598ab5ffdc6a327dd7effb36d28a755a94525a03ddc7e7beef5385b37c04e39294b64513039890d0ed5f60eaa37139518fbca3b7fffc713a6e06570308edc25dfabaeba2bbcfefd5fda5157da4e0acbe5edc093a3282874cf73439a'
|| '03d2f88706a3106d976749dede113fe1b2662a79ac6ba2d63585d6983e9ad0066ea5b263961e3072540c3a45cc617ff7b36ae458eb6e489e3bc64132d10f6a89ce5c383128167372c0800e4da82b2604f0c3b3a4c1c445321d6aa5f0268760049568358f'
|| '71c864c8243c3437d163e8f370ee41fde52e759338ce5ab6817cef90a7b5278d0c33a705225930018ac9927414677007b3dc66d4c4c292648654104d1a3766e2d9ceb57d2a08c67f2677633ebda0a63e5d1ef3d24f9b78c2272ffdc4959fddebb853bf78'
|| 'ecb4d3bff2b6b7bd5be4eae38f7fdf57de7ef8bbbf72dbafeefa2a879d5f484d7cd1de7b1f571dae86f3b0538a06e51c8b98840fe563ad152f2c2a0116959c9a99e15a5f1f5ab9f05eeed24ef6bf4cc97d59da6c8acdc08c49da10312b82418762323236'
|| '475e86340ca6288a8831f961bc000122d1f00763c17cd31b77fcaf62f79821f909cf965eadd8167938c0b4c5a3e81cc5155651656c3353d37afad2f77ceb573fdce1335ffbf9b8bbee7aaaf28b7be65637dde5e0cd8f79d7f907c4950967204edb403d63'
|| '1584847248746a341ad8256852194658801deb10b6577fbde781ad5fbae588df6a1f4f06182b03e7cec2b472a8abe8237757e825174b40a702aa768cabe003e761dfb8eeab9fdaebb853aed8e3a813aedc6dcab15fdcfbd893bebcebd4e3aefadeb77ff2'
|| '9581017d657fdaf6f9be7af0d930e8fc6cd036e9ca94dbbf64e2ceafccbae1e60f7cf893df7c99e4395464a7b95187c19bdb82af23430cce961c65c0c6cc24ed606d0afd1c115b367d39d30847752ce5499a3e22c14a6b4a9187b49bc12eacf8c997ca00'
|| 'c6bc0ee445402915b54d3dedf40bf7bffdae3913eebfdf45b7dfee824f5ef78beae7bf7bcd76035c3dcc70791aa96022299603035a4198868e5fe15f2ec7d815abcfeddc64e2ffa49c65e5b2cb88338b0ff84a13b36ed50591309c0a3732c713b286074c'
|| '74d25a292ddb4b85efc8972908cac1cc21dda0c06ba973a87fa002aad796fe5fce968afc3c3cd8aca11d71286346fabae833b49872597ed7aee5a39855ad99ead6d3e8d70c734f888e2eec9615a5140d0a00832726ad51b2ab2fc89486311386a1b52e2f'
|| 'd25acc250e5c313e8831a6a03f0541809d3d18d09857c64f9830728e8f3d16189795c35063a65c34a6d84215d74a033711bab163c52ed8cc903e63dc4b5e7a6583a2cfd7b3e073c71eff814fefbbef699f7dfbd1c77c6ef2b463bef08e238ff9d23e934f'
|| 'fad29e538eff62df40e57335135e51cfaa5f1ca8ababea4938f39e1b7ebdcd0dcb1873f29be97135021a94438e346ed2b7d0838b358e60264a3f563aa6b8d21ee74e9d7ce4bbcfba7ab7dd4fb87af7638efbca01279f86b979da97f63ee9d42fff63ce13'
|| '5fb641fba7fb8dfe74d8b1d9675c79d2677a4ce90a8e275c11778ebd72fa89a77df6f56f3b78b99f098551fc28d6885e6129e2c0d361b61974e325893220c9585354ed1c1355c61d79d7e7befd96f33f795d55c6e26e277695b6dcf9f08d3f75fde75e1f'
|| '756c7cdac281e4f024cf22852f1352896652c7d024b218df910e28423e69a34ee538b0ce36ffd7d3bf30a775f090365807d51a4da5950bd35aa3ab398b5e4783325c4a091bce7fd04f3a88e4a51031a0763de8bfbedc5fd5decec6e54a3a3caa50bc3d89'
|| 'eee296bb08a3e3cb7d29612c2e4a462a2f4e231399c4d158fde4be5ab290c859eb18068ae4833bc90892bb88f8ad48a44e2212df629234d6519865bca2746b3a5c5b561a73abcd33b27833155da40ca95a96a584c99cdadada88b5a2debefe8e67bb7b27'
|| '77f7d60e6be6fa08a3ca470471e7a1bd0d3aa8b7a1de6954db3139574fec49f8d8a06dfcb141fb46c70c64c1b171dbc469fd294fb541e5b0dca83dd278c86a25852d9272798166662d46a9f45be12341e2c65a440813e134cdb8528ea9a3bad588bc8e3b'
|| '6eeffac4899dbfb6c6cc8658cd0169fc934f425a59b2c5024594a2de06a34deae930b1e6b9e1202c05f4520a6884a33abe2d259bce4157ea9334226a485c66163dc918b4691863b7c0b08eaa138272c7d171a9f3a22f5e7bfd3947be6fc67bce3eeba233'
|| '4bd1a48f8e9db8c527ea094dca9ca6f68e71d4375027ad436a366a14817b00712683d1d14fb949925249fdf5e3dfbebc36a4c8a59c1be3496bcd3283487b8a7e22961180d32dba37939c06ea69897465d75ac39e5a4ff4a92aea3ca9e9e2137a1afad8a6'
|| 'ab1c53cba22312553dc8c5630eceb87a4477cd4deda9f394c44587348c3e707e2d7de7adbfbc637364bbdc1946da1a97d97214528e170d59fc25924263b674b0a4b0b4832339e3280f1020118611ec5d6581d6771a0c3cf9f186b85402df8c94a6c2a048'
|| '61c8e024522125c8cba9785ce7c4977ce8e4b32fbe78eae9279ef8ae99471df9f56bbe7d820b3a66f4d468868e3b5fed54a0197d82b0885b2622cc19cc0c47eb147626cbb21d76d871cea7661c3f2cefedb69bc5cc2ac0a54828698818baa157a13fb921'
|| '8238a494963203f817f16984e38e3b881515f95a89c2dc8acebce4aeb586d96a097991c33ea051ba882bf1d78654ca633533a36457e8206516baa0cef0a79e9e9ea2dd2b157c1c40bc15fdfd4f497fd96597b1b3d8d92466628d2b932396a045a25a77b4'
|| '99423800b49e47b8326748ce72508e7936779614b290f94deea2af8c7d6119c731b1a2e8f7b7dd3de2d88fcc044dd646e8164589d28f5bd0e50ac13c5e0490c24b2f971b75fbfafffe6ffe01b54c1fe8a2cec3eaa67cf2c29a3d29a5ce1321c7593d765a'
|| '623ba6e57aecb1cdac7288e5ce4332573ad870db8119476fde788b6dc7b4f25b729dfde0e36879a5096387995b018531dc721657f091fa369a86c24ac72b12131c9aa9ead14d6a3bba278d8ed16d1b1d5b37e1b10bfaf3235dd8716865ec4ba674d7e9c8'
|| '850d7374d036e1288c9329ddcdfc081756a65aa5362bf21c7ad1f97f9cb3bda28382458c5e40a211364ec981af61858d034b1c5548973a18c6f6f62a9cf0911b7ff2ab334eb978dad1ff79e8e193a3f649a71bd57e412da1635eb2c596413337988f6a18'
|| '3b19953067c85c1d069259ab8fc3ca27eb52536bf6ddb7dfebdfd237549d75c50d6dd71555d69c1e3ffbd9cff012168c71162bd46a66eb9c2b7208c2a071d0aeef68160febd16541fa1a13e8a08e79a4782b1a5cd498b935096202903a8a58d44b6a5b4c'
|| '1218a7ccb8c04f4e8d21ac31b1396349eb809b59b2dc4097782b2b8f2f9c1bab405718331b84869395c94bf49678b26043c7463e76ec5a6d23e8eddeb6dbdbeaa438115daccb092b02d80a274d0ab3b64c6c85e106b0a54a95da3bc7eb6adb18e63066ab'
|| '42ecf9c441506ed7ba545151b59d6d1493c38e55ae626ae44489556474c81c9539457b6189c8de39e5f086d47b59b1653d2e0c828a940bdd48eed62ed145e23bf469569c6ff9b297d5b699bc5d2a7ec309d2bb37edb2d39fdadbabbf00df8162a624b538'
|| 'aa43a702f3a2ae0e794adf42515482c517c7d1789a376fc43e22e56ebdcdd6772133d93d93ae07279166228d255411742626c9bfde48a85c6923856a190a272686dfc951f58330503f8589ff6314b64d6b66c12661a9932b95b1d448320ac388a03f95cb'
|| '650a234d599660714fa8da163b1db887fb6afd0f6c4f94d108c7e1871f95a2ec14f56208eae8968fe914857195b04b4a1c9455541ea382b8835257e2a03496dbc76ec6ba349e4dd0a1ea79c4b55c2b17b6e9a87d22da7a8c8241aa0a9dcbedd16b5ebbc3'
|| '728bf8942953ec8eafde3e555849d08ed0a3b5b0c05423d6e1229d1c29265268166b53d8a4f1b0861fe1f801014110fc2e31f631cbe432ec945acec158ea96177964195eacd04f59978974857217bd240c3bcfd451c797a3cab8af67d4f6591b761c551d'
|| 'bbf9964655424b01ea8f65955100a98239332fbe4751d10e8d279ffcef5f24c670827a3ae88fee6358faaaf06686824ef46aa5103f718103f455010699ec3cb1f88d24bf7decda40291ec7ccc87f896e121f7e722bf414079e190fe9fe7bef2d7fca6849'
|| 'c112f83c4ad8d6de0cc2a0e887d081a47e5257e120c58e1f3fbef0abd7eb508fd5b65b6f9d88ff68d2d1b15dac95ee403e62b82fea2754dce157dc07d3e399fb6a7d1dcbee240e86cbfde0030e18c84d3e800652884fa29bec8a8abe224982a908065d8a'
|| 'af41a2bf527aa39b6efcd104c46549bfac1cfeb6a3d2cecef69c11cacc52afc551781179a4859e8cb68e39082baab37352c0aa4d3bae680a3ac3b0321153e6260187e3021b8c095c381610db020a3bb555ed9a7587368479942ae93e7b1d383075ea5443'
|| '8b0ee4cd5ffbc617dbb2dc5499d962785121c48b6210c19f8814390e2928552981b606633c57658e3a27ea4cb7ab54b5295d19a33ac66da29d6ed318cf01973b8218e35b95c7ea5ace2aae8ee3c46a9da67ac2e77ffad318992e3e6bf546afa1f42ee2ac'
|| 'c92aa3e27d483b62cd841d0022ad4897ab544b2c2de84d49c7e3628ec6ee1a5636b93c53e3af29756cf659a32a1fc8b9742ca42cb9000010004944415430168e4a6fad4e3a0a298803d28182418fb16cf3a23c693305b8d5526c11f2e83e7b4cfec337be'
|| '71695a04ae6317b58ee9b346d479e209a33908f06ae982c10c31cf12a3936132265a7cc740c5d3e2138dd6722fc1c28c0e92a714875172f6d9fb27adf0f5e7bad3a93b9940e9a653c65a4cf2165603062506bcc3db1496370603c8608dc4a9404ac33410'
|| '3f6626a53038b4263924bd72a46c9ac4f2bcaad2bb70bec6c416330ec54ccc8c56614c022d3729a64268e443da74301413a6c3ac956eb7d1466bd52895f24f38ee887acc2e0b03ddaa4710526e5da13f074c0c6012cf1943b2935a1848c494a233b28ec8'
|| 'c0b8211d508af9035f6a29374c611093451be8b84241a94c29a6d454da8e148cbe4a7a3e763125cf65a5b7de835947c74110901540a12e3e01198598c2940dd6734b511cd897bdfca5f5e93bef9c2164c473e797b5d7c7b7976f55367d467102ad73923e'
|| '609d2607fd72e3a8983cd13f72e8c7aca85269e334cf3bfef3c463d591329672b77dc9c48735e5bf816a3505bdd013174557e458a3feaa1099689b6942293e53eb10433a083988aa080b219a4a6518f2c2103af5f6f691e290aa9576ec18d409c634d507'
|| '06a85a0e290a996afd0bbb95cb7fbcdf3bdefc1fe6c5039e963da64fdf390b95956fe7a8915d1c8cda166e86412e93bc2cc40c5d73eb2827d444c7e02152a281665eb4ad7501a9200673d139a07a3da7261a3a88daa899daa20e7bedb5ff92428a128844'
|| 'bf37bfe58d791430ba4d93641c8a38cb1246ad718c325991e8029db22ddae6d66884a38bd9969c79c064f56f21cf9e1c3bdc812c5ece5233695088be128621291510431a490afd23a2a84da52e54890da2a0d416c6713b0f606b86c05cbad86229ca55c4'
|| 'e8170aa2e1b21936c44df22fc7c9df68e4c3e95067b9cd28c56e30d0103391467f6576703b22d6e41404fa2aad492b3df68e3b48d128c71fbf7b1b540822a5946166e483e8ac89d03f98e460b2e8b3c6186265896d961f3fed883a4ba112bc16643c454d'
|| 'e827c68163cc1322961dc95c6da064cf400dfd435118a10f1193c237105ac13137eb0f54a0222457a861115bfa8a382c83011c0e6d4ece5080792233aefca59ffe3484f7b0e7f4b34e6b2a93a74c8643b017660ee8a5cfab20a4b85ca10c0c832844fb65'
|| 'ae54aab4351a340e9941055c9739656c758ea9e6488a1007b190654f8739006383d1379b4d32882263a899380ac212c68da1046fe72e28617ec33c81be51aab6513dc1fcc411b9a00c9d14ee0afb28189c43b2979de472d85e09e272e85823104c98519e'
|| '23dcc8426be7b8b8e7a857863e69913f3891c67cdcd7df20430a3a31d56b29291541971cf313910ee242b7463323d611dc193c351ba5a3ef7fe507d11035a8da7812537aed1bec1a8f399b39870d0d22262802d1849a16f35714c714c411a599402811b2'
|| '56a5cad830b32a248e745c6e53c40af57514c73149fb34d30c5e0185614c4df0d3307603e530f7f4a4795afbc591471e3587197069dd3bd4baa7d2ea6b14456dd66458e219a3bbc8ceb5aed2de44686c8268426f24cc44e4d0368510fc11c71206844587'
|| 'c622278b9ac37253aff7200411d6e0d9d5f58dd29477758d9b72eac73a0f3af9e3ed879cd835e6f8333e3afed0d3ba369a72da875f72bbc36a46181d852c5db0a43d79e6c7db97f61de669d62cc6e73a659455193a7da80292d16672d41153964167b618'
|| '600ea29c2211ed88849cc2b3cd0d61d2448797c14e45a73779ee628e725a9da342e4d0029a9918b3809427d9194c0239160acb96cc907f18b1c5226c9c23911c8337470e2206136c80676d909164b296452966a6ba72791d681576372d85d52a262953e8'
|| '4cc692d42f4053729e52a489d01ed4c45bacf0573a24e9ae55bc911b4caa21da22407d647062dd00ff80904331c1e498204d26b3d3f095ecade549a09512126288e68c7e5e8a29578a1297910a09935b8d9ac9000761c0c3e7b2c4577618367fe9847fb8'
|| '64de936c7a6ca5cc24939ce51271d401bd34312b521ae510531497a99964145763feeb3dff544b725adef5aac3769a3f6942e7779ca93d6eb3ba0b0322697fc748c6110c3722ab3425d8d1333a210e736aa4fdc8c8528add83100b8f2c92064c03a58ab4'
|| '9d9d632941f90d185431749129202e8594a475629ba4a1cb7f5d72f51bf67eeda6f391d1a867c009a68506c59a88992943bfd43aa00ce569f4436995007d508182222666261dc67821211c8a02a5218a34fa67444479b38167a21086151e0b7de5ae106f'
|| 'd68ddf13e7721245868dad4360dca1bf94b17352af37095d09b31213692c52096324398aa2d0ceda7e7b8cdee5b259ecb1fde9fbcfe3bcff176c6bf732a72e8561ca8126063f42fe39163359d4b4469e486528a28c02f41f4d01fa912cd07996d0b80ed4'
|| '331fa0dc412f69376528675390b09609b1516f5c4d9a47b6f9bdb87dc26334cad15fef530e7dd32822d60aed0bee7889600c80ac68ff805419867eda240ad9b0539656702c88cb8e75d06836c59c504498fb9a3921ff886c6648c6a3d495e4c0d8d064b4'
|| '38d7a62c18d7c606053a90d36c293175226dc860681a701071b83b8963d0d06ec53a561ab9719814618390417b2ae348638e09a332a6228bfa1399bc4921cc56ad613091cecbcfb44b112865f9b3b7a79bb5ce94cd6a64f16228866c53de9239a604eb88'
|| '214d210cd314ed54aab4d934b34e6b05e0c4cbe7d6f2712e650be6c4393133c5414c2e47742c7932d7e7949283e80874828c724a08438f08b40cfa6c1bfaa282afb14d52a125c74d8cf13e8a4b9a5a2fb04462b3a1bfb25692312d755857ce131b1a6335'
|| 'd28758695c21162a885dc0284c800421a15c4b8ab362ec66e87fe5b8045d538a14518cb6b178610ed0574195327c69504a914658883b4e0ac2d025a9cb9a2e406596a871e59557268ffdf107ff1cdb51fe598c7a0108465a84b415ca12458cb1e7d0ff0d'
|| 'fa84b090ba12eacc584c8c49c9615e913986b0463b6b280a14656817a690a2b08d72d42d970aa14887745a19eb4cedc9acde7de7985afb3af9e91eaa9292cb8626fdfd0d8786b351881ec57671f51c1a71f1c322472bb4756d790dba81c6314571400ea3'
|| 'dbb85c239c21ab7d7ef1861bda8e9e7ec981bfb8ebae73ee7ff889731e78e4b1731e7cf891731e7af4e9f3eefed753331f7e78deccbbeffdf78ccf9ff185f3b7dbfd8cf35efeb653ce7df3e117bc77f763bace7cf95b4f3af390e99f3aebd6bbee39e777'
|| 'bffdfb7162c8ae48214c718491494a6b6266189e445adc32628830a071c1e99c237670a0232bdcc4ad16c561664c489664d0c130b2f2276a106595cf88d95a67ac9421f25c3342d31449320c466b2d590c4c6b9c9df7c0035283226cad5dea0d52bca834'
|| '4caa51a98d7afafa09ea8099f82b305714807924931d388bfe98aca899a56460883bf8c90eaafc1c1048c32fa33c4d88b0582549523c1b236fbf8e4ad8f54373206cf973d2984a96a63990d8a28d1b58944019b92057746db41dc5789b969d442977f91c'
|| '96f7b9fe53336a3bbe669b7f9ae640daacf517e909bb4dfd7d8d22b2e493a669d1b7f2dc9294e1c8d8b2c2c029620c7f998e5dda3115fb089bda0fca21a759137963a6d7985c6bb51a5561d827d09f35d243d23ca1a85422158460d001e31765499dd007'
|| '72082a0d833429f493fec0e858c6e6645d82491a79b8647629b23f3c68d7b73d3a75c8e73c840c7b3a935b596b0c165b8336b268342943c60eea478405430959cc2be26f5196b415c14fc68dc220820a185350d22285b47596633131052b59dc89983000'
|| 'f99ebbff09072d7734b0e514451147a833635c2e5cd04b13276e44adc547532331146291149db2a4e1a8abcb2d97c9108f59a8f749530e9b9d367a7e4959a33bd48a12f4df18dc153490fa0470d406faa804d6496689c332d5d10e14c4a4c308ea12da38'
|| '25a99f642d6defd07fa35093a457e42840c5d966ce6403f7381eb8f98e6bbb9a127724094a01312b6242438373a834d5b14b28f5d60af3789173403a0cb11b963aad03b7db6e2888463e36ca63c3a492a8143b61ad744811fabe93bcacc59832248b3a4b'
|| 'dbc858b3b96be0c581d6e2217fea48bbc0e430b4f4a2f9819949fa536a2cee04d6b6e8d74a295bd565bb22f57a3bc63a626542306a83211fa0a11ab53a35b163c6ac4831d634b4b5f4d50446165e44f267374f46cc77ec58a25476d2a19f568a6ac82bd2'
|| '11298536d3017a3b93bcdc28b8d10da05e00a2c5a685c3c3b06714c64aea8b3a613c38d4d35118606c234fc5c89b03224dd8d9ab13ba03495c03e35ac600a61642020c3f5ba4c50329185d8196e21c495be798871c332b760ced97d241fe1c5392ab3408'
|| 'ab909825156b450a2f028e98908ccca231ed906f5f7f0ffa4a86792524877546a1c69ded558cc126855a17f1a5001903864ca1538ecd832495f9d111e620e7d824edfde9728c5196e3a4f9f581be67efa996f0a285b906ed4115ecc8ca1c16c8cb21e636'
|| '0da3b5548c1146d52d612a20a514491b4a0da5ce45f998a7e49ec13846c1d468d4a8bdbd8d9872d76ce03392497f76ec6187debdf3ceb0b245e97550d43aa8d3eaabb435b2b0eceaf5257f83d1a19331bc97884543113a333ce5ea96a090c5ac1078c984'
|| '4b08b38e5962ae09e97eb66ffc9feffee7f48124bfd072782e87f10c1d451770149e8b179db3b03f737a506e3bf51ff7ddff81d4f1a508bf6c4177ff879f78fa99cbcb95b6cbfff5c87f3e9aa4f945c4ea3d03bdcfcacf568dacd69429ce1aeb2c266166'
|| '268b85541658662e06cf6042a99cc8e0b373ae0877f0cc312806fd251f52ec5863b40c7aaec2dd641974ca33e4ef20450ecc4ccc5cb831d4494c9ac5025f3407ae54e8858a147799ac6440323345d0e9c115ec141519ace14b0db072ab5ca0f1860ba343'
|| '63f1abc2308d8298d81229d204fcc41414827987441c26955239a02866c25a8f392421c6bca430b98611fcf0d6ef28251d58aab695b0180f50a95a22e332766ef84ae8b1e35d1c44cc96f1b69dd1d8b631a4e0c65c49e5a84a6c426a0e60eacc03ce5274'
|| 'ece1b359ceb714947e1cb0ae078aa81c8694274d9a30661c95a288aa305e34147230ba087da5bdbd1dceccd62c2ca6e5725adae3c7d77c7c60930913aeae0fccbf255679cd667567d31a8d1bdb217f4b8fe228441965cac538d231762909a2c002602922'
|| 'd22169708eb0cbccb228b2a6004a3af4737639d8c3e84f069c76e9e326ebffec0e6fdbfae6aeae330696d662f82766b6ceb2d5c8b7843ae29964612c972aa4b06836c020083431983894a751aec6b0884b11313b9205df142f124401c2c22828ee0a7124'
|| 'be2c1c818e50387486fe702c77b6b74d503d0b6bcae19d3844fd4315525f771f95b10bac9829869125652d9770148fed36a35e7cb8fc7a2574d7d8a4d637b6b3e2d2c600763673aaa03d0dea552dc794e245a3847a3761cc94ab1dd4c40e741057b1bc69'
|| '1a68e4a48312b99c91063c60302478918851b79276c86f61e24cdf9f956e5e70c46fbef79f51d429826abd09fa8cc52852457f2d8147a5d44e69d310a1a90dd6f3a49e805f4c3088d8d89066cd2a928e787918215996b866b3ce298caf0c2f35cdac89fe'
|| '9390fcacb1d61aedc4248bbb463f0a43690b5aabc7539b743b15c6a6bddce9348505cf80c362e7b01496a884ddcd125e0a22b0660a6d9ac1da2bb22d9300001000494441545a81869d7d9891ac71d2ffe48fd913b9a29fc4c88b5480ddcd1cb78822b475'
|| '14055629a2f67f6d3ac28c42347dfafb290c4a88c5d861b6d456467ba3ef91b1149042bf6108c1cd282ac00b40c96acb864639d246ee9246429a0322cc4f293e6c8a2199357392b6661b109b802ae54ed2aa44162ffb84f15eaa74526e35a5b0a1199c4a'
|| '6185421d11395518efcd6652b4a918856857671d26a661f4b05ccb92b496491f90b8124dd64571b7a23b9230e44113264c28f2ace1855c9835311e060606288c234a60fc6530042d2678c943e287981f4b6184b68b29401f2b45b1457364e5f2f0bbd17f'
|| 'fdf9d50fb5c5744ccf82fffd46a375aa25a60cbbd25a1022ef0873070050d248a91f2f044ac714a22d0dea1c57db88758860871783bce8cb61a4c1d5518c7b155f899ab56e97d6fb9fadf7757f854df3ca1db7ed78ba55c775f3aad64db5565f2be918e8'
|| '20cea1c363692146962d03c7927222e874f093ce5c88b8971187678d0e269daf63ec1861255e04efd53ab51ecfe5ce319586715517c795ccaa0a69bc1a41f0c9a19c18ac39d58e321e3bf0dc566aebace64eb745e5f6b6a8d2d66658b759155483527993'
|| '669a5656a40c2b10704b06a72343cc4c0e0369d9b4126dd0481cbccb60c5e0c6d486d88a496985f9026069d58f4a14391d44c25364a98c98a5b596f25afc208d30f8c04859e80b83c0a24e06b3db760f3c3072e2c1846bf83ebe3c9e14be213173311135'
|| '07fa894c4239765d422819a1e3318c35075178d610859500de9461824bb15032ea106885891546148c3b03ab3569609700460d91a501ec5c75b455090b2cde8ed3116ae078e17fe62ab296cb5a5359696af47693c6c4a68d23c627cb9035b555daa9516b'
|| 'f29dbffda31e21a3e5bcf3f9f3feea5c7657843ad6fbfba813c6ca40ef024a3051a78d7e8aa17b7bb94406bb037d0be751b512d9b3a69f6697cb68190f6676bfffd1679f7e4947fbd901271f0e5c3207262f364507f081222331902c3e9797a332855850'
|| 'c3b044ac22622ce01a8b7586bd3059a6a5afca8282ca93c40f9521ca6b0e8657d25ed1b36dda77e1d4c9a75d7f6dd7e83b7643d50b75a82ad5125bb485b451a0991cdaa9895d2331702a95120c1cd90dc9290e158521a3ec849acd81e21e0454f8331617'
|| '675218797532686b2b9f40d1f8d8fc2457b4afc1222435a0e58ecf7ffe8baaaddca1e330c4fb8a2114819702648cfc641e63b9b3a5268cca52391e3a3c96cb6bd063ead4a9e6c13b66cd9d76d811975723bab2deb7f0bf1132727983d2263e81064c2e4b'
|| '28447da59e012a128621a5e84735f4d7208ea9d2d64ec6584c54254ad01f34e6d4362c8079a317ef150be6873af96a5bdc3871ea3bbe757b1743c1c1c247b86fb2d1241b3836ca6276c28b5d8a1d6283ddcb082f04652cf051a809b030a69a046b823096'
|| 'ec14f99b4f23e427de9d41a2c398a37163da34837792d4a9bd5aa22060b4510d0b3721af06fa92258531697148bab52b3b51b37f002f5d190c3b07033f2442bd9b307a34fa4680595761de90bb33d60541798563aab7a3cac0a543edb81c45308c18fd31'
|| 'a546b346398c730bbe8ce520c11798de9ef95c2d4776e2445223d5fb631fbb8ad266d386984fa00385ac28c02c2b3a693270e7540a1439f40ff403c65070693afafa1028e5da60dc1acc75484a51a0312f55a9522a17736880b272ecd0d4c046a1850215'
|| 'a28f37286d34519e227919131d12f4139b66142aa60052423fadc2582c4521785a0a0387752674b4ccc178f38fc3d0e559e22cf40e317fc5d2cf8210f968f42f4be26fb29c6ae8dfb9941104e833aa088f11375d64002ba54884994976522d5e7e2ce60c'
|| 'c23897f92b009ab163daa8ad6dee727a100ec6f8b8ff77df7f68a371ed67e469efcd49bd7b80f33a5e521262c9236f92435f2861ce6dab544183a801839e3097f70fd4a989fea2c2a06082362fc6ae49d0bf292332754c2eb547c9d43e37b62dffcc65e7'
|| '1df928c67f8a62d7d953adb39aad8662f9c0804ab22c545aab96d182f90c4359dc8c7c5b628bc66db96988dbc1ed08292044d65a9916a87fa0b9f5db8ffce0abeebacb8545c06a5c064cddf5367357c3bac93ac6bb91c5d05684cd200ab143a0b10037f1'
|| '80576822bc051ad245b85301f561b78082982cc71444e548b38d56a08a8b82d062d0386626ad753180f04c8307e6e341273926124e83c2cc28dba13ca21c0b8f21b831ceb3348d17275a0547e2aa0a93981e4c2ae50eba1913a6e8b4ac0c866be8a4d14a'
|| 'cc4ccc4c0e93116116c6281e8cb256ef03808545cd366b03542947980c3119640d1adb1691a2c4059c17a23973e472a86b5d142a54d9b8521c3b2d5dccb2d35839f3147be3c82fd20195c3089d4db908136840ec3031bb525872818e721ae638f5d4ab03'
|| '0a934a256655d28630b1513920d7518e5cac2cca410bc2509689b28ac56a4c7b270f93cdb05eb36ef84c735c5bdb8d0a665509df661bb51e1adb5642fe8eaa91a2c0652eabf7b9366c934d18db6692c6406aeb78bda2953b7ef7f3abe66e3171ecd73079'
|| '5e62d3fedf9b665f4f25d606768e137de328a0de6e7c46cbf262b1d0d81d30c6910e025281a6263e416bd44661128fc039a434c7fdb1666dde77b7db66f3d30e7fc7bb6fe8ea9a3c2cb791348c43b659a3e6ca68ab6a1c5040d685013ba88236702ecf9a'
|| '2e429842795956c34edf008c066be3881cf0228e71795e77ce361d518ab8aef00ff17553a91cfd2047fb0788c7f92b5fb5951d4e8f89b016ca51c08dfe5e22d3845115a12f1907ebcc09f33870785768baf66a6cd2045b9544286bb89c96f7fbc0e90774'
|| '9f72d0d11fdbf1955b9ddf5e5637e185a047d9d454630d03212007c3b414282a8521d5fbfb6902bee3a2342c880d32cea127e4649294da61a446981d4cada7a9f281d994f77d6eab4d3a3fb3ff1bb67aa4ab6bc5062933bbcd369d98509e24c0e9ca0191'
|| 'b209c58143fe0324c632a575e96314d8dca1591236a6b9828d522a71ae3937e55adf02ad5c861d7d454dec1a31da2344f59a8d5ee4853661eb947318812e09b1ab456bf1e81efba855cad87654daa403cea6fd0e4ed71e33eed6c2c87711fa5739d44e3b'
|| '9b1b070b6405fa85597f808e1b2b97b249072869f6c338632a05cac55aa3bf5131d7b0b5b6a3ad9c37eadd34affa981a29dbb60eb295a85487a1652ad85975b9cc5168070d6ea641a6d987be9838651bce993ad93c616b9b23e627e598bcd16cd6c05f19'
|| '17a8cca18d5ddae873165f4af266dd29127f729ded55676038268d7e578a14c61fbab74b29cfea64f284c005e3d2a1bf18c2002483178f0ce963368ed187b4a25c05d886954287481ca62a6df6ea3050b61c445659e72c0c4f97e516e2b4052388ccbd65'
|| 'ccc3a520143fe49fa29c9c283724c6afc20b03d99c345e3ca54f8501db808d0dd9ba38506edcd876d7acf5b9b436a0e7cdab8ecae42f3fb9eae1d7bd62ab991b8d2b7d25e2e6a398bf13930db89262d2ca518a174fa923c1e095b92e0815b5b557603384'
|| 'c4ce903309290cb70abebc458131c9c0fcba4bfbfea16cedb313dacbd76c7dd6948553f1424aebf8312aa4755cf711d51b5b9be8d22ccdd324b598de0a836a30b2730e4e4b6863dc713ac634be48f0b8d489065630048998fa1bcdbde7752ffcfc87aeba'
|| '7cbfeffe72f6a6dfb8fdf612f242427a4e87a4b9ef81474ba42bbad2319612e3c83066480ea99159ca8cc5680848544710b18aa881895fc1504d3243a981bad087b028e798461b09be1f8ca6c1ac598ab50a1185513629a588b9a5b63cc37fd813e00a7f'
|| '74f5e22e71a119212fc208513a2841932268952e133a641a208cee25c98bfc8bf6411d87dca56c11764be20eba348c6cc7443a08180b6540b4593418b6b6ee7fbdfd362cabd9bc724c8f27fdf31eab84768ea681871abd4fcdd659ef6ccefb1e8c55f3c1'
|| 'b698ef57b6fffeacd9fd309b81475cdef72f659a0fdbbcf92f4cc40fe7cddaa3d5289a0dc36076de6c40ea0f6936734cb3363b22f790cd1a73d246fd614df4e8ac590f489b2e55c54d8fded65560c066b5eefb29efbf2774b57b55da779f6dccbf27e99b'
|| '3b3be48187639d3edc1c98f78856e97f36df74622fb8aaa53219e90135b4a6f16b930cfc51dbe6ecb1d570763ab0700ee78d7bb128fd3dad2df87b48e95d11a57f6ef62dbcd334faefcf19aff123e5b78c3f23ff9d5ef1a98587ecfdf6df1dbadfae1fde'
|| '685ce59a7adf337f5279e3712c1eb5819e0559675b6c02b2ae245b24a641ec300963815236c5786e127644b18ad7eada35ff57ef9d7b27a5fd1fdf758f6ddef39dcfbdff77cfd52015f51abd7d4fc1487a885ce3e1b4def37056eb792052f97d69adfb01'
|| '97351e7079fdc1b4defba0cad3fbb5cb1fca6bfd0f2b9bfd0bdb4a68bbda9ca4bff761185affe62cf9b7b6f99c88ec1cc49b23e1f07f28a4fc21a6fa7df581050fbdea955b0e489943056dc33bbce2158d3ced7fb452e239814ae634fbe7ceceebf3e7c4'
|| '413227a0dabf6cdafb685eef7ec426fdf7f7f7cc1fed37dc8766bdd87dc61993077e74d5853f78c36b5e755aad67ee552aebff6bcffc279fe979f6c97a5b898dc58e4b525be8da2b018c867ea75de660085832a96197e7a843d6ec5fd08f3e3047dbdacd'
|| '93c6953ebcc79e6fb9e680b71df5645757975d5cd00a1c3bbffe353593f7df6f1add0f04b63e3be0644edee89e1372630e67fdb3b3c6c2d9d5d83e8c2e30bbbffbe9bb75903c858d52375ab66f78f9aba15fb640537e4f14a4f76adbb82f69f6dea75d72'
|| '2fdbc683d59866c78145db65f7bab4f68f72c80f369f5ad81c2dcfe7234c73f3bfb5be67fea5315e29ebbb3730fd18b73dff6cf4cefda7cafaee296b734f529b8ffed6ff6f45d972fd64599d26e2ab4d40f95cb6cd073aaae1bd067d57bbe623da36ff95'
|| '257db3b37aff43361998ad4c7376d6ecfb4767b5f4d8d16f7ef388f3f9c0e34f1b4c368f6997fec3e6b5076cd6373b74cd7fa503f3efada8e67dcaf4dcaf6dfffdb16ade1f72f301b2b52775a4fba0d7b0edd3d5e5545aef7bbc12ba7b95e97b30b0030f'
|| '2a3bf0109bbed92595cf4eeb0bfe95d57b1ee1bc36bbd13b0ff35fdf9c5865ffaa84f65170f87748b587aa713e27520d8c81c6bf38af439a73c6b59566b3491eb6cdde47024a1e46df9c9d35fa1fcd93810674597cca5cf3daed776e542bc1a3a6d17b77'
|| 'a4b3fb6c52c35cd6fc77acccc378399ba34c634ed6e899930cf43c9cd47afe9d357a1fd4367db0a4f3d91d956076dee89de3d23afaa7996393fe879bfdddffc993de4728abcd31697db649fb1fe2bcf170ad6ffec371e01e2cb747fdbbedb6fc5fd858ac'
|| 'd422c7f7afbef8df471eb2e7ffa5b5851faaf73ef3e37260ee33cdde6ece9b79e0521769ebd8a53662634d5273d634ad767853cf9b19da38cd9bbd8dacdefd6ce01abf6dd6e65d15bbf482b7bdf98db79e70f8ebba67ad0706a96058b9054962ae4772e2'
|| '89bb2561509a871d94dc92236719da4b5571c73b9873b8c3474ef15d2c8eb0b8118c36470cab959949870139d6d4d1393e3614ee76ef03733efed14f7efabc8f5f7ccd9bcebef0ca09372cf33f45d00a8ee9575f1ddc73cfbde372e2f2403d234b8a8208'
|| '366a805d354866a02f2bd25154f8cb4c61a0af4298837f18e313299e5131bcacb9b473fc264fd128c72373db02674c3b336be71ce14e72b7d80116f7b249256ca8fac58a9a00001000494441542c8e87b7b54137d229ec5c2d5c36ed73791e3b76db262c'
|| 'dbfe1c3ac1982c741a4c2fe58bbbb85be8ece4898a3862982a62820e85108cf82ccbc828a27a9a96e6d2936dadd86beffaf0e377e2b5bdffc688ea97b97ce147777dd32b2f3ce5b883ce9f7ef261e79ffaaec3669c78cc01338f3bea8019871ef0d619db'
|| '6df3920bca51fd52952fb8c435175ed2ec9d7b0935fbba22ce3f54d5f6ff76dc7e9b0b379dd839b3c4f9cc9092f7a77d0b6776c63c63971d5e39e3e55b6cfafe88cc65785dbf7eeedcdb78d91a764d9e9cbff7d403e7beebdd533e72ca71879f7bea0987'
|| '9e7bda29879e7bd251fb9ff7caadc75f621acf5ee6ccc24b3a2aa62ba4fe2b9e7af2e18766cd9ab55c3ecbe63bf8bccf41fbcc75a6e7329b2cbc304f165c4c79cf25bbeeb2ddcce9274c3de78c53a69d73f28947bcefd8a30e7cdfbb4f387ae649271df3'
|| 'bdcd3aa87730edcadcbbbad87ef4a2539ef9d8074eba63f2ce6ff854a5642eca1add97955c7285ce06be13b9c6af6cdafd97b431ff9f1d65f70f97f6fc3da2e65f93dabcdb3babfca36ce0d92f27fd733f6a9a0b3f34a64d5ff4f65d76f8e173f95cbfac'
|| '8e950e7d479e0f74f53dfbbf4b755ebb6cf25b5e73d15107ef79fec6e3cb3354de734159e517c4ca5df0b2cd379bf9ea6db6fe607ba9fc7f9c645d8d853d5d2a492e2d6bdd15a4d9ffb9a4d9651af50f604b6a66dadb3733abd5665658cfdca8b3f3fca3'
|| '8ed867e64eaf7ff9e79e7d7cce7f9d733c5407f9d335a56afaf8d153f6fffce693ca33d381b933435dbbe0ecd38f9e39e5903d67be61e7575e641b0b3e5c8dcd87ebbdcf7e78e2d8ead786a67f2eee2f7fecf4ee83f7dde3d3b16b7cb0a2928f5643f3d1'
|| 'a4ef99afc4aefea34963a2db54de7fa736037f2e71f3cf8119f88b4916fe367003b764b579d786aaf1599df7744d1a1b5ffaaec30eb8f94b5d67cc9d3e7df43f35365437a9f7e3ffbeefe9d7edb0d5674f38f6e0195bbca47d866dcc9f41a667c6984a3e'
|| '63dad47dcedf77af9dde9fd79eeeea5df0d8a563c7f247def6dad73d88396054a3f7339f39a73965da3b7fbbff9ebbceb003f3cfcb6bdde71d73c8fee79d74cc21e7c5d4fca0a9775f6aea0b3ee892de0f94b4b9e8a52fd9f87b73e726bd43757bbedddb'
|| '4f9cc8e3c6f1ad265df0b12987ef79de99a71c7dde8947bff3dce3a6ee7fde29271c72fee9271e7ede21fbbff5bc986b33b374e195b6e799052bd269c68ce36bef3af5e85b4f3afac80f1e79c83ee74d1adff6a1a43eefb27acfff3e48cdee8b2253bb88'
|| 'd2fe8b28e9bb941a035d271c73e82fa64f9f9ed108c7a38ffe2179ed8eaffe75dabfe092acd17d49a4934b7be6fdfbc3471cb6c7cc63a6ee7bee49c71c78ded153f639ff98a9fb9c77cc947dcf3bfa9803bf73d8f17b3e81f671c3677919edb1e7ceb79e'
|| '34eda099271c7fe08c138f3d60e6a9271c32f394630e9a71d461bbcd78f9e61d172bbbe0ff9a7d4f5f62b3051f8c75ed8349ede98b173e33e79252d4bce4f043773f7fdf7d77399fcd8299b5eea76672ba70462968ccdcf1555b9cbfd1d8f092909b97e1'
|| '85e68369a3fbe2976fbee9b7acce96fb4b1bdffcc207ba4f3d7eca0fdff3ae633f30f5f0fd666eb5c5b899b639fffffabafffba11ef4b13c5d7809673d9750bee0d2926a7ce8900376bb60da94fd66b0199859ef9b3bb312a5335cd63d7397d7bc7cc64b'
|| '371d7361354c3f1265031f8a6c7f9736fd17db4637ca5f78b1cb6b171db4df1e974c3be1e407bbbaa6a6b412c7c247fe3a70f8dbdff8c3976e3efec27ddff19619254ebb9a3dcf7c8693be6faabcef56d358784725487f17b8fe7fe8bcff5e4efbfecc59'
|| 'dfafda02fbc3bc7ffed750f7cfbc65a7575e30fdacc32efce09907fef66b9f3aeb3fa3b5ef4aa8b456a3a8b55ada5a2cacd1acb996314a2453bd18a73283895b468a5d34fd5b1885044375a86aca11318470a4694a9698fa6b4d6215059de326bd82b872'
|| '32ebf285bff9f35dc7fdf8f78fbcc2b9653240ba11cfbb89982317c6955c71e8147662c5d86ba09c308c48eba0a530333593949899822024630c1928cfccb813e5794e381cd5ebb88d7c261b0f38ebd86aad4929457267e6225f718f9cb215c2cc8bd318'
|| '18b2a2479a658ac250d36a1e599a2077e2c16cc071d05918a0830f43fdc50f18e4461aa9c320a09014c5f884a8026582302cc01411d6d2e54b975fde73ea91bbdffed64376face51c71ef5eda3f678f7cd334fdaefa7334e3ce0d6738e3be0d6f34e3af0'
|| 'a7e7bf6bff9f5df49e437ef1832fbfff6747ee7ae08f44f63a7eb71b4fdcf7801b0f9c36f5c6a3777fe30f27bf73f20d075df19e5b7ef3fdcb7f72cf6fbef89387eef8ca4ffef3e76b6ef9e72f3e7bebf59f39e5a73b7df5825b0e79c73b7e74d81e537f'
|| '7ff6d96727c3556fead4a9e9fb4e3afc6fef397e9fdbde7be27ebf79efb17bff66c629fbdf76d651bbdd3275f77d7eb4fb61bbdc78c8aebbfef09d6f7ad34f4f3972e57e0b7db09cae33a60e4cd9ebacdfbfefc4dd6e3d6cd73d6e3efaddbbddbcfb4ea7'
|| 'fdfa7d27eef1bbb38fdbedf7e71db7c71fcf3d61dfbfbef7c47dee7efff4a9ff852ef24e3598fc39dd3f72e1d1cf1ef9f66dffb8ff516ffaee71d30efcf87ebbef7c71ad77ee074a5cbb5027dd3327bf6d87f76df3d2f6f725034fbd6fd371a5f3de77fa'
|| '4933ceb9f0d48bbef5c9d33f7ed419077e73bbf71cfce7ab3f7dfe728bd17351e28e1f5fffeff71ebbe78f0f3969cf1ba71ff2ce1f9db8df7b7e7ae969fbfcea4f375ef1f37fddf99d9fde7ffb35b73e78db553ffdc5b51ff8f959479e7dcb11bbeef483'
|| '2377dfedc6930f3ae8a6a3f7daeba6a326eff1c363f679eb0d671f79c40f1ef9e3d77efcc81faeb9e511b4e7a37ffac64ffef9ebcfde7adbf73ff4b3f79f7cc02fb6fbc287fff08d2f7ee219e6c159a7a5a5ec345e7ee1d9f32e3cebc83b7ff6dd4f21ed'
|| 'ac9b1fb8edfa5bce3e668f5b3e78da21b7ec7bf97b6f7acf11877d7fef03779c75c201d36e7ef0ce1bef69a55cb5eb95979f3def8c13f6fcfdd4bdf7b9fa7dc7bdf7131f38ef7d1fbcf0dc77cf38e5a429e796c3e6b917ce38fd9cc30ed8ed5c9df7cc8c'
|| '6dfdc25d777ef585c71d76e025071fb4c7278fdc77ff1fdf7ef355738e3f7e9fda732d5deafdf5cf7f74feebbff6b13f5c7cda3b7ffecb6f5ffe93d97fbee196d97ffee12d7ff8d935b75c74fac1b7ee71c9bb7f326df73d7f74c2f947fff888c93bde7e'
|| 'e59517ce5b513992ef05ef3afaa92b2e39f5b70ffde1865f3f7ce7b77ef5a91947fcfa821377ffcd9953df70ebde538fbef9dc696ffcd9d4c9c7fdea82d3def99bebbe7ce90353a7be3a5d51be6b325c5e24679c78c87dd3f63ff8a64bcf3cf637671ebb'
|| 'df6fce39f9a0db2e3ae3f0db2f78d701b79f73f23eb75d7cd661b7fded37dffaf97b4f3cf0a7dffef6977a56a6fcf34e3efa89734e39f08e19a71ef0eb23f778fb0f4fd87bcf1f9c7cc0f49bde70fec137bffe9cfd6f79fdd9fbde7cecde07dffcb199d3'
|| '6e3f7dda01dda3e539153b6cdfbc72e6bf2f9f79cc2ff7c0d8dfe3901d6f7ef7e9fbfde8f2738ef8d58c930ff8f545a74dfdd5cc771df8cb0b4e39f8571f38fd885f5ff49ea3eeef9a3e7dc48549faf5c5ef3dede1334f3af857e79f70d0cfce3b5ee6ca'
|| '7d6f9df1ee7d6fbd68fa01b74e3ee3c01b0f3cec901f9c72f0e9379db4df2b7e3c6d8f137fbcefbb76bfe9dd071ef583a3deb1ff0f3e7ce6213ffde4fb8efac983b77febe6c7fef29d1fcfb9f35b37dff5abafde7cf5a74ebf75ca697bddb8c71147fce0'
|| '1dc7bce1a6e3f73ae5e6376ed3f1d733a64e1d58b67ee81bf6bc930f7962e6c97bfff6e277edfdcb9f5d7be92d074d3df886434f38fe87079dbef78d7b9df8b69bf67ad73b6edafbe4dd7f78e4e477ccbae282a37e7af169fbfdf4fedf7ced278ffce1fa'
|| '5b1eb8ed9a5be6fcee9b375f7fc5d9b79c7ed8ce379efcce3dbe77f41e937f30f51dfbde346df7136e7efd3907dffc8e69bbde3875b777dff4b10f9cfceb19cf615c089f4f7d6a46edce1baf7af48a8b4ffce51193affbc2a7de7f7ed78c0bce7aff45e7'
|| '9c36e3f20f5d70fe7b4f3df6fccd376aff80327d17dbfac20f6e32aef4c17df77ceb07a71d7bd4ff1d7fd4e15f3e6ebf37fcb3eba4939ad276cbd67d5d7f56ebba82abaa9f0e02d97770390c2931e0c42093bc9c73a4f1e9db9122bbc8f01c3450255c44'
|| 'e20c8a56f870019b53c360cc716fa48e331b8ca1b06d37d21de7fee91f0f7eecc8b32e7f333ad24ab1dc74d3a79d6697714a36a000c53169d8650133596b0a634cc1eda077a035fc6ce1c75056c464393497b8627bd9a06e53c984463a9adddda88a4332'
|| 'a483513a9485189823a51bf46786110c8338c36e6484dd5b0bbdc400ccb2d59bbb39ee63acc11ae530142cea3878875f71cab33810516e24f74183543c249c53432585fdb27a4271a98497e2362b616b53a0979337d12b6128764d3fb03e79324be38ca8'
|| '82bc318b5c8ddd09b95f79f6fe4957d749cd2bce9dda98ca6c24a1e42922ee41e962b6124fd20cfaadec7dfffd5b65143aa22cc9675526acaeaec9b9d45574684d7a2d7d57568f958d2775c798ca0b7d610c7fe923673cf19fbfde70cf94c927fd7eda7e'
|| 'aff8cda7df7fe4ef7ef1adcb7fffc81fbffba73fdd7ce53f4e3e608747a7efb573efe4c993f32e18e6b3b090ae6c5923c6635edcaee7a26d866b57d153d24b98302db8744d4d97dc4f6aca7fba31184fe22e2b5dcc76b4f065e30f3e4b5f11bdae38f7dc'
|| '86948701b268461b8cf1dcefadb63da9397dfaced94987beae67da01bb3c7acac16fbaf76fb77cf56fc7efb3fd5f3e72f6e17f7ee0f6ebee9cb6e7cbff76eda7cf9add3573eadc4f5cf0ae7ea9fbaad4615043492b1c069f97bd4b5da58c2eb4adf48b65'
|| 'c39febb3d453c69ddca54fcb58101d9e6b3e6b22be94ddd535b2112765886ef2222a77797e2e227da460d7353997713128d267a4ec95cd4be2ca9c558c49189daba2cbca942586bacc85d22ed2d6729772455f91d1f2381bf39cb46b2b3ee682aeae955e'
|| '0fa4ccc1b4927e5084dd605d07ef4375102eb23b2df1443fd157184b7a710f8dfb5cdc83657575b19d3af52d0d8cc3678e3970e7d947efb5fd3f4e3c74a7bb2f3e6dffdb8e3afd805f7ef49c43fff0db1f7cfe9f1f3b77daa3979f3d755ed7d9c7f6c93c'
|| 'f85cca5a97e2ae9421b52e29bcb2bac06c73e460b0c0908aa280b4e622a9c54dfeb66506e38ac538c57311b0f8b2741f16c307a622110c520723d23a4d860b09738e370d4be3f6b9ebde47be76d39d4fbc79caca7dcab7367399cd8c89c3909473584b5a'
|| '4ac80eadc86255163b5ccbc5b675a7c5b7208ec256e2c55ecb3b344c3fad5012ca1a0c957aadcc4ea918b1411050085d61395206e334cf323191cd605eab72d74945a109f0e6e0587411199a0f0664c1a57899505cb81db76218d443da4476c25d062668'
|| 'd4388e69a0d650dd34ea4b7f2b037f5d2f09a04f3899e4b150a1d1d7cb2a6c104ab7da61e517fb0da2d2be129ec03a46400c4f794913a358c6e43aa6de2aabb3411aa5d24026350e3b9294670d7230a48cc9c9912531725829b2306c068d1cb9cb2a07db'
|| '6604904c628121095956c847213d76319d62c39588c331afe84bf5f58f7ce3b61376d8fbb88dba6eb8211a2123eabaf45257a994b9ad5a229b67a498090634ee8e5839247385a1aa50b103f8d90000100049444154186c4962586e2c26204218c11205a5'
|| 'd3a286e33c8342081bf5b4ca323217c38f9949180cba69050733c31605b95c0850619c324367ebec0a928e1acc61c088c0b2f32aba88e0b9389925a870122926665ef44024853a3c8a886729ae50ad56a74633a5b6b163a81245a024215e3c014fc01358'
|| '4d023eb927e009ac55026aad96b6160bdb7cb34959c026d1d82dd5ca92860dc5d6c0c071243b848386992d74c2552cbec2bde4c24ec1202388c345c12052e48861a0c2504334879d53833886238ecb635e564bf82bfdfdf627dffbd24dc77ce4ab3f9ed4'
|| 'e59c82b105130a91179d5d975dc649a3a6f334d5921b21d7454134a802d20c7a0db9434779c26ee990700e2ae551dbb03476ac187e62df4a6a62e6420c3ec90fc9a708930b33cb8d06330d9526892b3ba6a25fa80318cd44318d687717e957747159ee78'
|| '99cf9683fa0cde07f3b0a0eea0961090bb83a1ea9829c7ee7703ed5b9db011d598f3ee463daba755c41c4ce9ef9e8027e00978029e8027b0be1018b43dd6177d575acfd3de7ddc13ca24bf8d957da61c908963a6403b228b1d53083317c619c1c8b34c30'
|| '7b96ce5ab9256806dd622c890cc62cd2b1221d8494a48674d41e96dac7ef62b8ed13dff8ce4d977efb1dd3deb6c301d3c60cc61fbc6ffed22d4d14b00d0342f1aed083194ad0e887942d3218cb5987d2b3155b8730fe483e923bec7862e7958806b328ca'
|| '76438a16c37371201cb2932986698c3ab245fa2c279b1b47d45c71b9483fd2d95b1b60bc273866760a3bd7b817ba0cc6977a8a1889247a23c0414f0783141109dbe064034d7d21d33394f67587f697f3c8ddf1ba376c9323aa3f3d014fc013f0043c014f'
|| '603d23b0c4f25acf145f91ba8fa7cfcc096dfa61ca9b5f4cea7dff75591346a0c60e200c2b314a9181c32e1bac2bb85ae750b7f82858413099c48974045b880bc10567cb0d9b8ac470533aa434b364b94446552652d07eaaae8cbf62a0c7beeb1b37debe'
|| 'd830959f87dbe5ad6f58605c36d04c6a8e60143b185db4e810f7a02cf22a6e0ebab41caa75730e7745037dcd71708c786effe0943cd0413f39ca255fd9f1947b6104aa565ee21e9a81222e1e194548dd245c7ee90a5bc6a461060761a01676f74d2c22ad'
|| 'e2c534fb2356aa4a0028f98b0ccd4a741c140b752c2a2077a84483ee14fbd0bd012d5810ba6b769b76e8b9871cbaef0ff79931e339fff6efd072bddb13f0043c813547c0e7e4097802cf85807a2e91d7a7b8c50f00ef75e69c57bd7cb36f94027575dae8'
|| 'ff3b9bb4ae60e02898358c3bcc5322b1bc60f0d04a1ccbc3b2a490a1b3a648adc5304d2d45511b71d0ae49555f1fc4e32efacc57be7deec7bef9ab2d8a48b85420038d5e17970332302e1d4123189d722762b1fdc8101582603cbb4243442131cc502a42'
|| '7132d950d3887f5f0e31882e95e4ce58ec90ca8e24e16066626609c053eb74b889e0b6d4a959519e662dc35b29923c02d65428b754cce7f6303f59c86180dca107734b1f665e9c09f312b718a78301e296bac0b896fffbe37fdd017d75e70377ffe45b2f'
|| 'bef8df93bbbafc2ee920287ff7043c014fc013f004d633026a3dd3f739a92bbfa97bd4dedb3dfdd24d3abe15e4b5b36dde7b1167b5c7b54d4de85252362b6cd241634f3217a34fee83027311712c84208bee448571881b5993b50cb520228b8c1cc16053'
|| '21391b5066b47cd21fc3bae3acaf7ef5fa2bde76f83907de70c31fcb7d99e64a7bbb4ad354b2584adca2cfd50a16a2482b908b1b3b55dc9d58aa70e1fbb7651566708e7a6679ce62c869ad0b5d597424d4c188e90bc732a74371ccb8c05fd298229e2571'
|| 'e7d019e2369a3076b50c4093c54e59b20a658848dde4fd8099c1199e722a962b31f43570e6308a1b5ad93ecdcff428ba699ee68fef72e84157effa918fcc257f78029e8027e00978029ec07a4d40ec81f5ba022b525efe5cc21bb7f9f853b3fff8dd3f7d'
|| 'e2131fbe3aa2be7705aefe9320abf50726b51a969082b123f988f125c69bfcc9287c5526d84730c414f6311d0c25431a1e81c485d5e6208410664d04779a1bdc14e930a62c83db89790a93d68594b9d2185d1e7fe08201faf847bf7bf3477ef5bb3fecca'
|| '3a6c77ac599326b228dd392208c3a9e422c6297660a11ec1da45f94c01ab42c458157f56725da14d4a524418864aea072509bb8cc4cca4b52639d8295278164155c4ab258a2985112a7f6e097bad64a14fa9149135b969369bad38ab782d6799cb736cdf'
|| 'e6449c3b0aa1241ba2406992434337668653910b1461039af05dde2c207ae0e9587fa477a309976ef6f69daf7ffb0e1ffc2fb37040547f7a029e8027b06111f0b5f1045e5404d48ba1b65d5d2c661f1db8f3a6f5c36efbd6ed86d27705941ead92fa6f29'
|| '6ba41abb9ddae5144701054180cfef1189e12606aaec4a8a1039a072b01b2dc14c12130acf389d184eb817e7129cca218565c42732d80f745c0a0dc7af68647c1af669afb42edc59a98025efc154e2261255458a0c0be3515c8888bca47c2646e662482b'
|| 'ad5c1486123caa202d4b5d4424a2a465e6223fa2c1d22564890c6a104551114f0c5ad14fd2c6a59884d392d8abe84221929f489a6724772983600c674602034af1129085a19b6fd3de9e7278c353219db4e56e6ffcc6fbfef4abd953afbeba97a78a29bb'
|| '8ae5fb649e8027e00978029e8027b0ce1018de225967d45bf38a7431dbd9bfb96ec17db77deda79d63a3b354da778ba9f7d4439b3a18a8e4b294d8c2f8539aac1844d8bd3430e02c311918a69645274bc43929ec6612232ea4b83b43b4c8a8b48c6fd322'
|| 'f0c907f383d995a5a60c19c7149518fb9e440a31463f99b98850186c7031337252a461c5e940b70269e44385f237eaa127eac2ccc4dc92c1fc464e69a93016030d6d639243764861dcb27119cbf3aa4a234d80d906799e920ac15a1319ed2801430e0372'
|| 'a2631cbb2cd4e9ff92c67f7a26747e28d96e8b33ff6ff6dfef9efaa52f0d300bf4552ddda7f3043c014fc013f0043c81758dc08a2da2754de335a48f18357fbbe58b0fbceed5afb8a823b0df8d5cfa24a5b5dc6675cad23a69ad0be3cd388699a9c88094'
|| '23b861d889c1d9facdfd412374915223d849165fa9616511b326639007764e99437c0e47a634bc6d07fd68599152c40fb66811866765f35c328173f813f19d587f48e024069e8b9d4f713bd4a56544cbd35081d13de451f41721ec6006714410f5f4534f'
|| '45c87078e587a41dc919878166649550c699cac869a2a2265140398cd201cde6199b3e459b6d7ad3a437ee745edb8edb7ef3dc59b3168e949ff7f7043c014fc013589e80f7f104d62702a31a34eb53455655d7595fbe60ce2bb69cf081b4ef990b2b417e'
|| '63cc766e29542e6d0ec068c4de28763bc5186315506b9774494962980e3ec1402311ec8f928863ec4c42640755e21406202c2f056354844d002b8c497efb5ea40897888b44f21259f4488e991c8c42662666b89d83816b531bb8bec138c3dddd0d37686b'
|| '4c899c5bdcd6839fe28bf8d64145d413f9890eccadfc995bf720869e5aa17c5a5cae528a3ac68c693291a3553c4a63c6380343d494b4ea330d4a39a70ce44c10b8eeb4d9bf20d6f73cdb59fec276c71cf0be236eb8f6a633afbb6e01f9c313f0043c014f'
|| 'c013f0043658028b0d950db6862b51b1ed5f1a2f98f3b71f7e6bf21e6f786f96f45cceb6f1479b35926a49e1137d4ec48618061333ae6289b118699a1c763e1d0d2244002d39c4c013111f44874de860e45a52306e59d239892f694524d6f02279303331'
|| '2f118929feb9c993c046f3e57924798048e7b969c34e67206944e02ea23373711ff622c6380224aeb539f45614441125594a8d669336d9f4253db41ac7984d3a33635d8a1d69ce0d8c623049ac73f3d3dae3cf6afa7af9155b5db2c5de6fbfe686a79f7e'
|| '66f862bcaf27e00978029e8027e0096c480446b78836a49a8e5217f983f612fcd98ba63f7df9b9677f75f2db76ba3034f51ff52f9cdba34cc36a9b902e8c3427d10a639438a242480c3b114129775aea30f874cfd8591c6a0c8a5b762b99978fdfb25599'
|| '985b22cf2292a9a41311b708e3c1e51a5b99f234bc34bbbb1d3982658deba2284856b806efc5c3a20bcbcfc92e72cb4de288aecd342d748ae39094265d4f6b5ac257555418b266ad83c4aa8a8960b42b1a609abb308e3fddfe9aedae78e9ebb7ffc5d4cb'
|| '2f9f37d836ab5a8e4fe70978029e8027b01a047c524f602d12506bb1acf5a2a8a953dfd2f8c2a5efbaf3d0fd76bb84f3fe0f87b6f6afc82646db94b4cb4993188bc0a660948ab800f5c233ae4472e7c2357811a38e197eec48761c093baece99c22d9fc1'
|| '07e3ade82ef90cc66166626672cc6ccce8bf70d4fff4b64e076c51964427dc8bb4480a43b065640fe63bf4ae1605493cf90d7c18a2c59f874a4d4eac24341c1afd39bb6d56760da46a1a45890e936e671fec8dc34fd016136e7872876d9f98dcd59523d8'
|| '9f9e8027e00978029e8027f022212056d48ba4aa2b5f4d86ad7745d7bb1fb9f9c7dfffca8eafdce284c0d47fa5b37ae6d22645a126933b72a448fed4133b4522a1c66e9fb185a1170421c9df3ab54c24c69c85314bb0e354a0c861d39261a006e286712a'
|| '46aa688632171b8b439fc588740ea561b7556b2d4130682d392652cc2a8e232e3c47bcfcb60869361b2479c9df1d0d828064f7539e8b405c64875404cea54ed12bcf730a95269ca4a18331b98b8365b654974ab5e20713356d3d0afb17c6fa1f3ded6d9f'
|| '9ed75939b77b4cf8ddf37ff18bb5b53bba62257d0c4fc013f0043c014fc013586b04d45a2b693d2c68c78db976c3972ffddbc6633bce8838bd5a9be693a6594b02b64ec1b0b426231db0d89b9436ea24465ea554a646a341f287eee5e73169e851fc0880'
|| '2558b110d3125af12146a988c41cbc8bb16815d93ad5c47b748121198611491a8938785f4e3f0984a06ab8b64ed8d224466c0ec3346b2614e9804a71896c2e21b4ca87ad561b7662c70fb3cd363db67fecf88fbde5d07d7ef3d1bffce519e8b6688f7695'
|| 'b3f6093d014fc013f004d619025e114f60e50978a37405acc448facd8f3efbe86693265c6cb3de2363ceae7769ed5997d45c5b093b977942266f52a51c53a899162c9c8fdd444551141119ec6862bbd441962ec69259f4af305011289698089cc39e628c'
|| '8a4856306b8b388a982a542ddc235dda37d9844d0e0bd23916235444e28a012df7d1c552922424bba47118a15e9a14ca4c1a4d97274d1e3dede8a12f9b3cb9f9b15fde7af7c5bfbbf5a10beebcb97f7297ff5c3f3a311fea0978029e8027e0096cd804d4'
|| '865dbd3557bb5bbff3b1eeb7bc75a77bb6d8a8f3f33137bf1eba81ffa4fdf3d338304e2b437dbdf3496127340e348581a23ccb8a9dd3c51ab8a1a82dbc458898b9105ae610035464196f1af4632ed2e95c9b70d938cb3e3be3b0f9e98ab4cc5cdc251f66'
|| '5e366aeb19f51087848661d8fa7101e70afbd9e586c8581bc46a688524fa8b4e7c853d014fc013f0043c014f60cd11f086c5736079fda766d47efaedffbbefd043f7b8e2555b8ceb6a8f1a3feeef99fb544735b06160294d06a85c0a2869c827750b2355'
|| 'cc3a91650b5982dd21487e3e14b7a5ce6247144999b965b42a2689cbcc43e38559928d1beab1ac7ba7534fcdc338ead1ac33d91d0d82a0304a65c7949949fecb52f9195766b845607c8ac13a28218cec2c1ec6be6400001000494441544dc961d757f296'
|| '3c60a8da9ef93dedf2ecc513f0043c014fc013781e09f8ac5f44049658472fa24aaf6e552f3f7beabcf79e30f9bba79e70c485db6cb9c965cf3ef3e43ded6d71e64c8392668df0159f3471510c3313b36066a262b754dc44cc8881305ac121c6e17051c4'
|| '1fe2a2e10297f163d7da29156f6618b74ecc5b223130c56f59919f16e55694e237eea138c110258db4d61882d8850bbbb165ba6c4affec0978029e8027e00978029ec0aa11685948ab96f6459d6af2e4c9f919c7edfbc8b9c79f7cddd87195cbbb173e33'
|| '4b2bd717464c511c52962743f828e2c20855442ca20926e12261dc979cf2515f64890f4c42189130400b2fb9cb2ea78831c6e64a4cc82268c44b668c98984ed2482431464598972e5bc2868a18a61afa8ae01b7e61a066594628d76d3a71a2374a87c25a'
|| '15b74fe30978029e8027e00978028b09c0425aecf68e5520b0fffedb24679e71eaad1d65f30993767f3aaff73d9135faf24a39c2677243ccd89984b4b26ee11653b0f5c9dc114211e42083a7c411296291c1477b31442554eef2374eb1f3091b3127b28e'
|| 'd22c95a05125406814478e59f22462e642c448d5b08015049991632a0ef9d10171c8b304e5b9213146a320a4b85491ffd58955295e145b627af1043c014fc013f004d64d025eabf58780583feb8fb6eba8a6d30fdcb93ee51dafbaef9469875c19ebe47d'
|| '9a92dbac499a8e32979abc30f654105082dd53ad98d81a0ac891c25dcb1d46a2821031d12241a88414424accca5648202d8674d8aea40056631446b4a2235091cd13e3421d92568ae4e74ab1db491a6505d652e82c212b32b04edda28d5783724407624d'
|| '3a88105393fc58693dcd2888cbd44c2505f9c313f0043c014fc013f0043c81354240ad915c7c2624ff1de6074e9fd67dceb4dd6f195f0ddf65f2fe4b2265eeab96b811696bd3668dc6767450a35123d9a164c61ea973d84d5d24960a3763f7938a9f3d5d'
|| '0415cf4ef64bc57074a688b3288498395464a2c1e7e1ee88e35410b8406b27e1addd5627690b19ec0062623a8900411a12db54764c51226530ac492b18a33171a029cd339599643029f9e38522e0cbf5043c014fc013f004361c02deb058c36d397dfaf4'
|| 'ec2f3ffbda939377dae5ea1db7ddfcbd25d7f8ae4b7affcda69e35067aa8b3b3b330ec1a99251d57085772c4b8bbc59a308c4f0d23b41018a40abb99043f855812c9319a4d44292d9fd5c56f248111cab9cb1433b1e625b19899104619f211b1843c210a'
|| '067121d0490c538d446129c69eafa17ada24c796e230e2acaf26099664e85d9e8027e00978029ec08648c0d769ad11f086c5f384faea8f4feffdc11766dcf1f6b7eef07e18a61f6a2febbf042acbea7ddd8531582a9729c1a770521a1a0c36838329d812'
|| '8d5d542d86a818a76c602eda221d2217a718a68eb5892ad5670a8f112e775f7d7560eacd0e762e1023b48886bca544d9b1b50aa62ec4c0c3c268c5866d11452e8a5db1639a274d3c5ad2614006711097278c9fb4109efef4043c014fc013f0043c014f60'
|| '8d108029b246f2f1998c40e0ca0b4f9ef7f65d5f7753deffcc2774deb84dd9b42fc0d667f13f25c5e5c5a914cc51d87b8511a8608832764545c430846d08a3948999f18d5f61b7522354eee4a23084e7e26c867518f83a32c4c857c1201d344e5df1cd5e'
|| 'b5f242094e6932d819b58a8bb244277caba7b6a844e5302605e3b59665d48452695b845cfdb99e13f0ea7b029e8027e0097802eb0c01b5ce68b2012bf2a5ae33067679d3eb6f235bbfb414d8cf99e6c0dd649246dae873ce66303473729493c69560220a'
|| '0ae7e4674d599c858148ac8925060c469203cfb2b359af0db42289df08528e22989ccc92a7447126c7337641d1fae257d8a6c845f293f04191cff7711c53334b29813e7d59e2784c7bff40ac6f7c86d26707e3f9bb27e00978029e8027e0098c44c0fbaf'
|| '2c0198252b1bd5c75b1d02f2bf414d7dc7cbffb6ebeb76fc42601bef0ff3fe6fc69c3ccb79ddb169928271ea0806eaa2420c2b6a897c320fc8e2d9612793618c2a1510362b61a232a945bfc044a31c8e888d31ecac25d89ec58f018831ca8cbd58b62486'
|| '3002492f0a5788c5cce4505692198ada3b5db7cd6bf54afcdba7d3e4fc9eaafad8f9d75d371f09fde90978029e8027e00978029ec01a21a0d6482e3e93952220bfa1ff954fbde7d9a32f3bfe77afdae6259f76b505e7ea7ce05e651b8e6d426c73988339'
|| '0c5022079781d9993b4522e22656c4cc108790e26e95cedd6885979e1ecb799606599e6b87dd4e665e1cdd9021144a4496b4a342e4cf4cc1831ccacab4a25a1498271afd4f34c6b47ff5296b2f3ee98a0f7dfbb37ffef363cc85352b51bdbc8809f8aa7b'
|| '029e8027e00978026b8a805a5319f97c569e40d7e4c9f98fbf76e9bf5f39a17ad3d8321f9a0fccff555aebee21d3c46628539aa6a4a2900c33191d5202bb332c5561286aca8da1380829cf1a440e56ec4a148b0dd6200a23f9d15482714ad866a5dc1ab2'
|| 'b2330a5fd97555794e3176464318a3c638cac2c0f5684a1696f49cffa8f4f38f57ed55fb9e77eadf37de679fda4a14e9a378029e8027e00978029ec09a21f0a2c9c51ba52f505333b3bbe596abeb7ffde5d7feb3e5cb363a7ccb4d3a3f580edc1c930c34'
|| '351b674d4ef247eeb5d654ede8a45aad468da4895d52a6246dd0d83163c899cce954f63847ae443c6e2e6799a52c4b099ff049764b25b6fcbd51314e2d8c5397631f16e534d3846a307a1b91320bd93db9200e66fdd7362eaebe6aebef1d70e289ffde79'
|| 'faf4baa4f5e20978029e8027e00978029ec09a26e08dd2354d7415f2bb63d69706ce9c76c657c794f84cce6a3f8a23fba8724933cfea4ee1d37a96d4a85c89a9528ea95c8a60581a18a903a459853567da472b72eb8d37ce7510f6c300cd58233726e4e8'
|| 'c8219118a9b2331ac020cd98a9116ad713abda82b6f8ce27629ef9923dde74fe76fbedf5b3737ff293ffc120cd90c49f9ec09a25e073f3043c014fc013f0041611508beefef60213983af5d5e9b107befe775b4ceab830ab2df8bf206ffc2234cd6ed7ec'
|| '7711190a5d4e49bd4e49a346113edfcb8e671495555a6b748ca63a4f9d6a14bb01a5544e1acdad98e417a8e417a7724b544b124a95a27e58c1f3287be429cdd76ef9b6379cf9fe7bfff2bd833ff7b967a65e714563b4fc7d9827e00978029e8027e009ac'
|| 'db04d617ed60a5ac2faa6ef87acaff06f5f61d263e71e25ebbcdaa868d8f4779ffe74b54ef0f4d8db25a376d34b68d021895f2374e4be50a0de0933e763fd31591491243b965eb1cb6499526875d5182d84051d83986fe571b682e54eab7f9a61b7ffee5'
|| '074efed89e577ee67ef28727e00978029e8027e00978026b9180374ad722ec95294a7e43bfab6b7afd0327ef7bf7a533dff779ddecf9b469f43c5cd536496bbd94672d1bb4bf56270e2357a9446645f95a322ec0a77956caa940c31e953ff7446483c0cd'
|| 'cfd3beb4b3f28b6c62e767cadb6efefdc376def96966762bcad3877b02eb0601af8527e00978029ec08642c01ba5eb684b4e9d3a359d76c00edd5ffcf0873faf93fe13ebbd0bae32496381339989e332952a6dd44832db683a7c841fbd124129a6302cc1'
|| '1855b04b154c544ba9c99bf86cff485facaf5c502d5d3ae94daffddd495ffffa7cf9dc3f7a6e3ed413f0043c014fc013f0045e5404d65265bd51ba9640af6a319327bface7a1bfcefad307669c7919a503e7e8acfef76460619a37fa290ec8e86074a3d4'
|| '39c73673ec5853ea143594b6bd01cf7d36e42fceab06d3a21d5ff1d98b0fdeff3ef9d951bf43baaaade4d379029e8027e00978029ec0ea12f046e9ea125c0be9c5587cf7d4b72c7ce88fd75f3fa1640e7df5cb36fa7087abcd2ee7b5243059389a0a9296'
|| '4a256ae0237faf753dbd6178ebfcf6ea91cf6cf3920fbdef9f7ffbdbf4ef7e773e7775ad70b775b4327c9827b01e13f0aa7b029e8027e009ac2304bc51ba8e34c4caaaf1a7dbaefbdfcdd77de8ffb6dc6cdc5926e9beb77fc1d3a3b6a1ec942e48d2746e'
|| '9efebb56ae7c339d34e9fcce1db7fa6bd7cf7ed6b7b265fa789e8027e00978029e8027e009ac3a81954b39aa41b37259f8586b9b80189a7aabd2ef8e9ab2ff278e3df9b8a7462b7fd6ac59ea99a039bf39a1ed73c946133f76caafbff7f049d75edb1c2d'
|| '8d0ff3043c014fc013f0043c014f606d13f046e9da26be06ca934ff2b3babad2aef79ff9bbf79d72cc33a3653965ca14fbba5d77fd77fb1b5f73c72ebb9d3e5fd2923f3c014f608d11f01979029e8027e009ac1902de285d331cd7d95cc4083df78a2b1a'
|| '333ef5a9dae4aec9f93aaba857cc13f0043c014fc013f0045ed40446314a5fd45c7ce53d014fc013f0043c014fc013f004d622016f94ae45d8be284fc013f0049623e03d3c014fc013f0040a02de282d30f88b27e00978029e8027e00978029ec00b49e0'
|| 'f9344a5fc87af9b23d014fc013f0043c014fc013f004d62302de285d8f1acbabea0978029ec0f204bc8f27e00978021b06016f946e18ede86be10978029e8027e00978029ec07a4d609d364ad76bb25e794fc013f0043c014fc013f0043c819526e08dd2'
|| '9546e5237a029e8027b04112f095f2043c014f609d20e08dd275a219bc129e8027e00978029e8027e009bcb8096cd846e98bbb6d7ded3d014fc013f0043c014fc013586f0878a374bd692aafa827e0097802eb2601af9527e00978026b8280374ad70445'
|| '9f8727e00978029e8027e00978029ec06a11f046e9a8f87ca027e00978029e8027e00978029ec0da20e08dd2b541d997e10978029e80273032011fe20978029e000878a31410fce90978029e8027e00978029e8027f0c212f046e9f3cbdfe7ee0978029e'
|| '8027e00978029e8027b01204bc51ba12907c144fc013f0043c81759980d7cd13f004360402de28dd105ad1d7c113f0043c014fc013f0043c81f59c80374ad7f106f4ea79029e8027e00978029e8027f06220e08dd217432bfb3a7a029e8027e0098c46c0'
|| '8779029ec03a40c01ba5eb402378153c014fc013f0043c014fc01378b113f046e986de037cfd3c014fc013f0043c014fc013580f0878a3743d6824afa227e00978029ec0ba4dc06be7097802ab4fc01ba5abcfd0e7e00978029e8027e00978029e8027b0'
|| '9a04bc51ba9a0037fce4be869e8027e00978029e8027e0093cff04bc51fafc33f62578029e8027e0097802a313f0a19e802740de28f59dc013f0043c014fc013f0043c014fe00527e08dd217bc093678057c053d014fc013f0043c014fc0135821016f94'
|| 'ae10918fe00978029e8027e009aceb04bc7e9ec0fa4fc01ba5eb7f1bfa1a78029e8027e00978029e8027b0de13f046e97adf841b7e057c0d3d014fc013f0043c014f60c327e08dd20dbf8d7d0d3d014fc013f0043c811511f0e19ec00b4ec01ba52f7813'
|| '78053c014fc013f0043c014fc013f004bc51eafbc0864fc0d7d013f0043c014fc013f004d67902de285de79bc82be80978029e8027e009acfb04bc869ec0ea12f046e9ea12f4e93d014fc013f0043c014fc013f004569b80374a571ba1cf60c327e06be8'
|| '0978029e8027e0097802cf37016f943edf847dfe9e8027e00978029e8027b062023ec68b9e80374a5ff45dc003f0043c014fc013f0043c014fe08527e08dd217be0dbc061b3e015f434fc013f0043c014fc0135801016f94ae1122b2180000066b494441'
|| '5400900ff6043c014fc013f0043c81f58180d7717d27e08dd2f5bd05bdfe9e8027e00978029e8027e0096c0004bc51ba0134a2afc2864fc0d7d013f0043c014fc013d8d00978a374436f615f3f4fc013f0043c014fc0135819023ece0b4cc01ba52f7003'
|| 'f8e23d014fc013f0043c014fc013f00488bc51ea7b8127f06220e0ebe80978029e8027e009ace304bc51ba8e379057cf13f0043c014fc013f004d60f025ecbd523e08dd2d5e3e7537b029e8027e00978029e8027e009ac0102de285d03107d169ec0864f'
|| 'c0d7d013f0043c014fc013787e0978a3f4f9e5eb73f7043c014fc013f0043c014f60e508bcc86379a3f445de017cf53d014fc013f0043c014fc01358170878a3745d6805af8327b0e113f035f4043c014fc013f0044625e08dd251f1f8404fc013f0043c'
|| '014fc013f004d61702ebb79ede285dbfdbcf6bef0978029e8027e00978029ec00641c01ba51b4433fa4a78021b3e015f434fc013f0043c810d9b80374a37ecf6f5b5f3043c014fc013f0043c014f606509bca0f1bc51fa82e2f7857b029e8027e0097802'
|| '9e8027e00908016f940a052f9e8027b0e113f035f4043c014fc01358a70978a3749d6e1eaf9c27e00978029e8027e0097802eb0f81d5d1d41ba5ab43cfa7f5043c014fc013f0043c014fc013582304bc51ba4630fa4c3c014f60c327e06be80978029e80'
|| '27f07c12f046e9f349d7e7ed0978029e8027e00978029e8027b052040aa374a562fa489e8027e00978029e8027e00978029ec0f344c01ba5cf13589fad27e0097802cb10f08f9e8027e0097802a310f046e928707c9027e00978029e8027e00978029ec0'
|| 'da21b0668cd2b5a3ab2fc513f0043c014fc013f0043c014f600325e08dd20db4617db53c014f60c323e06be40978029ec0864cc01ba51b72ebfaba79029e8027e00978029e8027b09e1058478cd2f5849657d313f0043c014fc013f0043c014fe07921e0'
|| '8dd2e705abcfd413f0043c8175908057c913f0043c81759880374ad7e1c6f1aa79029e8027e00978029e8027f06221b0a118a52f96f6f2f5f4043c014fc013f0043c014f608324e08dd20db2597da53c014fc013783e08f83c3d014fc01378fe0878a3f4'
|| 'f963eb73f6043c014fc013f0043c014fc013584902de285d04cadf3c014fc013f0043c014fc013f0045e3802de287de1d8fb923d014fc01378b111f0f5f5043c014f604402de281d118d0ff0043c014fc013f0043c014fc013585b04bc51baa648fb7c3c'
|| '014fc013f0043c014fc013f004569980374a57199d4fe80978029e8027b0b609f8f23c014f60c325e08dd20db76d7dcd3c014fc013f0043c014fc013586f0878a3749d692aaf8827e00978029e8027e00978022f5e02de287df1b6bdafb927e00978022f'
|| '3e02bec69e8027b0ce12f046e93adb345e314fc013f0043c014fc013f0045e3c04bc51bae1b4b5af8927e00978029e8027e0097802eb2d016f94aeb74de715f7043c014fc01358fb047c899e8027f07c11f046e9f345d6e7eb0978029e8027e00978029e'
|| '8027b0d204bc51bad2a836fc88be869e8027e00978029e8027e009bc5004bc51fa4291f7e57a029e8027e009bc1809f83a7b029ec00804bc513a0218efed0978029e8027e00978029e8027b0f60878a374edb1def04bf235f4043c014fc013f0043c014f'
|| '60150978a37415c1f9649e8027e00978029ec00b41c097e9096ca804bc51baa1b6acaf9727e00978029e8027e0097802eb11016f94ae478db5e1abea6be80978029e8027e00978022f5602de287db1b6bcafb727e00978029ec08b9380afb527b08e12f0'
|| '46e93ada305e2d4fc013f0043c014fc013f0045e4c04bc51fa626aed0dbfaebe869e8027e00978029e8027b09e12f046e97ada705e6d4fc013f0043c014fe08521e04bf5049e1f02de287d7eb8fa5c3d014fc013f0043c014fc013f0049e03016f943e07'
|| '583eea864fc0d7d013f0043c014fc013f0045e1802de287d61b8fb523d014fc013f0043c81172b015f6f4f605802de281d168bf7f4043c014fc013f0043c014fc013589b04bc51ba3669fbb2367c02be869e8027e00978029e8027b04a04bc51ba4ad87c'
|| '224fc013f0043c014fc01378a108f872374c02de28dd30dbd5d7ca13f0043c014fc013f0043c81f58a80374ad7abe6f2ca6ef8047c0d3d014fc013f0043c811727016f94be38dbddd7da13f0043c014fc01378f112f0355f270978a3749d6c16af9427e0'
|| '0978029e8027e00978022f2e02de287d71b5b7afed864fc0d7d013f0043c014fc013582f09fc3f000000ffff378ef6eb00000006494441540300c05fd99ee0822cf00000000049454e44ae426082', 'hex'), 'image/png', 677, 369);

-- ── Reads (service_role only) ────────────────────────────────────────────────
create function public.get_centre_identity()
returns table (name text, short_name text, tagline text, email text, phone1 text, phone2 text, whatsapp text,
  address text, city text, hours_text text, website text, facebook text, instagram text, updated_at timestamptz,
  logo_sha256 text, logo_mime text, logo_width integer, logo_height integer, logo_has_alpha boolean,
  logo_updated_at timestamptz)
language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select i.name, i.short_name, i.tagline, i.email, i.phone1, i.phone2, i.whatsapp, i.address, i.city, i.hours_text,
    i.website, i.facebook, i.instagram, i.updated_at, l.sha256, l.mime, l.width, l.height, l.has_alpha, l.updated_at
  from public.centre_identity i left join public.centre_logo l on l.singleton
  where i.singleton
$$;

create function public.get_centre_logo()
returns table (bytes bytea, mime text, sha256 text)
language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select l.bytes, l.mime, l.sha256 from public.centre_logo l where l.singleton
$$;

-- ── Commands (director only) ─────────────────────────────────────────────────
create function public.set_centre_identity(p_data jsonb, p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  cur public.centre_identity%rowtype; nxt public.centre_identity%rowtype; v_email text;
  c_keys constant text[] := array['name', 'short_name', 'tagline', 'email', 'phone1', 'phone2', 'whatsapp', 'address',
    'city', 'hours_text', 'website', 'facebook', 'instagram'];
  k text; v text; v_ok boolean; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb; v_changed text[] := '{}'::text[];
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Valeurs invalides.' using errcode = '22023', hint = 'centre.value_invalid'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if not k = any(c_keys) then
      raise exception 'Champ inconnu : %.', k using errcode = '22023', hint = 'centre.unknown_key'; end if;
    if jsonb_typeof(p_data -> k) <> 'string' then
      raise exception 'Valeur invalide : %.', k using errcode = '22023', hint = 'centre.value_invalid'; end if;
  end loop;
  select * into cur from public.centre_identity where singleton for update;
  if not found then
    raise exception 'Identité du centre absente.' using errcode = '55000', hint = 'centre.missing'; end if;
  if cur.updated_at is distinct from p_expected_updated_at then
    raise exception 'Les informations ont changé ; rechargez.' using errcode = 'PT409', hint = 'centre.stale'; end if;
  nxt := cur;
  foreach k in array c_keys loop
    continue when (p_data -> k) is null;
    v := btrim(p_data ->> k, chr(32) || chr(9));
    if k = 'address' then v := btrim(replace(v, chr(13) || chr(10), chr(10)), chr(32) || chr(9) || chr(10)); end if;
    v_ok := case k
        when 'name' then centre_security.name_ok(v, 120)
        when 'short_name' then centre_security.name_ok(v, 40)
        when 'tagline' then centre_security.text_ok(v, 160)
        when 'email' then centre_security.email_ok(v)
        when 'phone1' then centre_security.phone_ok(v)
        when 'phone2' then centre_security.phone_ok(v)
        when 'whatsapp' then centre_security.phone_ok(v)
        when 'address' then centre_security.text_ok(v, 300, true)
        when 'city' then centre_security.text_ok(v, 80)
        when 'hours_text' then centre_security.text_ok(v, 200)
        else centre_security.link_ok(v) end;
    if not v_ok then
      raise exception 'Valeur invalide : %.', k using errcode = '22023', hint = 'centre.value_invalid', detail = k;
    end if;
    if (to_jsonb(cur) ->> k) is distinct from v then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(cur) -> k);
      v_new := v_new || jsonb_build_object(k, v);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then
    raise exception 'Aucun changement.' using errcode = '22023', hint = 'centre.no_change'; end if;
  nxt := jsonb_populate_record(cur, v_new);
  update public.centre_identity set name = nxt.name, short_name = nxt.short_name, tagline = nxt.tagline,
      email = nxt.email, phone1 = nxt.phone1, phone2 = nxt.phone2, whatsapp = nxt.whatsapp, address = nxt.address,
      city = nxt.city, hours_text = nxt.hours_text, website = nxt.website, facebook = nxt.facebook,
      instagram = nxt.instagram, updated_at = clock_timestamp(), updated_by = auth.uid()
    where singleton returning * into nxt;
  select p.email into v_email from public.profiles p where p.id = auth.uid();
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), v_email, 'UPDATE', 'centre_identity', null, v_changed, v_old,
    v_new || jsonb_build_object('kind', 'centre_identity'));
  return jsonb_build_object('updated_at', nxt.updated_at, 'changed', to_jsonb(v_changed));
end $$;

create function public.set_centre_logo(p_bytes bytea, p_mime text, p_width integer, p_height integer,
  p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare cur public.centre_logo%rowtype; nxt public.centre_logo%rowtype; v_email text; v_found boolean;
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_bytes is null or octet_length(p_bytes) not between 1 and 512000 then
    raise exception 'Image trop lourde (500 Ko au plus).' using errcode = '22023', hint = 'centre.logo_size'; end if;
  if p_mime is null or p_mime not in ('image/png', 'image/jpeg') or not centre_security.logo_signature_ok(p_bytes, p_mime) then
    raise exception 'Seules les images PNG et JPEG sont acceptées.' using errcode = '22023', hint = 'centre.logo_type'; end if;
  if p_width is null or p_height is null or p_width not between 64 and 2000 or p_height not between 64 and 2000
     or (p_mime = 'image/png' and (p_width <> centre_security.png_dimension(p_bytes, 16)
       or p_height <> centre_security.png_dimension(p_bytes, 20))) then
    raise exception 'Dimensions de l’image invalides (64 à 2 000 pixels).' using errcode = '22023', hint = 'centre.logo_dimensions'; end if;
  perform 1 from public.centre_identity where singleton for update;  -- serialises logo commands
  select * into cur from public.centre_logo where singleton for update;
  v_found := found;
  if (case when v_found then cur.updated_at end) is distinct from p_expected_updated_at then
    raise exception 'Le logo a changé ; rechargez.' using errcode = 'PT409', hint = 'centre.stale'; end if;
  insert into public.centre_logo as l (singleton, bytes, mime, width, height, updated_at, updated_by)
  values (true, p_bytes, p_mime, p_width, p_height, clock_timestamp(), auth.uid())
  on conflict (singleton) do update set bytes = excluded.bytes, mime = excluded.mime, width = excluded.width,
    height = excluded.height, updated_at = excluded.updated_at, updated_by = excluded.updated_by
  returning * into nxt;
  select p.email into v_email from public.profiles p where p.id = auth.uid();
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), v_email, case when v_found then 'UPDATE' else 'INSERT' end, 'centre_logo', null,
    array['bytes', 'mime', 'width', 'height'],
    case when v_found then jsonb_build_object('sha256', cur.sha256, 'mime', cur.mime, 'width', cur.width, 'height', cur.height) end,
    jsonb_build_object('sha256', nxt.sha256, 'mime', nxt.mime, 'width', nxt.width, 'height', nxt.height,
      'has_alpha', nxt.has_alpha, 'kind', 'centre_logo'));
  return jsonb_build_object('sha256', nxt.sha256, 'mime', nxt.mime, 'width', nxt.width, 'height', nxt.height,
    'has_alpha', nxt.has_alpha, 'updated_at', nxt.updated_at);
end $$;

create function public.clear_centre_logo(p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare cur public.centre_logo%rowtype; v_email text;
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  perform 1 from public.centre_identity where singleton for update;
  select * into cur from public.centre_logo where singleton for update;
  if not found then
    raise exception 'Aucun logo à retirer.' using errcode = '22023', hint = 'centre.no_change'; end if;
  if cur.updated_at is distinct from p_expected_updated_at then
    raise exception 'Le logo a changé ; rechargez.' using errcode = 'PT409', hint = 'centre.stale'; end if;
  delete from public.centre_logo where singleton;
  select p.email into v_email from public.profiles p where p.id = auth.uid();
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), v_email, 'DELETE', 'centre_logo', null, array['bytes', 'mime', 'width', 'height'],
    jsonb_build_object('sha256', cur.sha256, 'mime', cur.mime, 'width', cur.width, 'height', cur.height),
    jsonb_build_object('kind', 'centre_logo'));
  return jsonb_build_object('cleared', true);
end $$;

-- ── Helpers for database functions ───────────────────────────────────────────
create function centre_security.short_name()
returns text language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select coalesce((select i.short_name from public.centre_identity i where i.singleton), 'Centre')
$$;
create function centre_security.staff_email_domain()
returns text language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select coalesce((select i.staff_email_domain from public.centre_identity i where i.singleton), '')
$$;


-- ── The four functions of migration 123, re-created ──────────────────────────
-- Bodies copied verbatim from 123; only the literals named at the top of this file differ.
create or replace function portal_security.check_family_address(p_email text, p_role text) returns uuid[]
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_matches uuid[];
begin
  if p_role is null or p_role not in ('parent', 'student') then
    perform portal_security.fail('invalid_role', '22023', 'Rôle d’invitation famille invalide.');
  end if;
  if p_email is null or length(p_email) > 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    perform portal_security.fail('invalid_email', '22023', 'Adresse e-mail invalide.');
  end if;
  if split_part(p_email, '@', 2) = nullif(centre_security.staff_email_domain(), '') then
    perform portal_security.fail('centre_address', '42501', 'Une adresse du centre ne peut pas ouvrir un compte famille.');
  end if;
  if exists (select 1 from public.profiles p where portal_security.norm_email(p.email) = p_email
      and p.role in ('director', 'admin', 'receptionist', 'teacher')) then
    perform portal_security.fail('staff_address', '42501', 'Cette adresse appartient à un compte du personnel.');
  end if;
  if exists (select 1 from public.teachers t where portal_security.norm_email(t.email) = p_email) then
    perform portal_security.fail('teacher_address', '42501', 'Cette adresse est celle d’une fiche enseignant.');
  end if;
  v_matches := portal_security.family_matches(p_email, p_role);
  if cardinality(v_matches) = 0 then
    perform portal_security.fail('no_match', '22023', 'Aucun apprenant actif ne porte cette adresse.');
  end if;
  if (p_role = 'parent' and cardinality(v_matches) > 4) or (p_role = 'student' and cardinality(v_matches) > 1) then
    perform portal_security.fail('shared_address', '42501',
      'Adresse partagée par plusieurs familles — corrigez les fiches avant d’inviter.');
  end if;
  if p_role = 'student' and exists (select 1 from public.students s where s.deleted_at is null
      and portal_security.norm_email(s.parent_email) = p_email and s.id <> v_matches[1]) then
    perform portal_security.fail('address_is_parent', '42501',
      'Cette adresse est l’adresse parent d’un autre apprenant — corrigez les fiches avant d’inviter.');
  end if;
  return v_matches;
end $$;

create or replace function public.portal_message_recipients()
returns table(recipient_key text, label text, student_ids uuid[])
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
#variable_conflict use_column
declare v_role text := public.get_my_role(); v_teacher uuid := public.get_my_teacher_id();
begin
  if v_role is null or v_role not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  return query
  select * from (
    select 'office'::text, ('Accueil ' || centre_security.short_name())::text, null::uuid[]
    where portal_security.office_profile() is not null
    union all
    select 'teacher:' || t.id, t.full_name || ' — enseignant', array_agg(distinct v.sid order by v.sid)
    from public.get_visible_student_ids() v(sid)
    join public.groups g on academic_security.is_group_member(v.sid, g.id)
    join public.teachers t on t.id = g.teacher_id and t.deleted_at is null
    where v_role in ('parent', 'student')
      and exists (select 1 from public.profiles p where p.linked_teacher_id = t.id and p.role = 'teacher')
    group by t.id, t.full_name
    union all
    select k.recipient_key, k.label, array[k.sid] from (
      select distinct on (s.id, fl.relation)
        case fl.relation when 'parent' then 'parent:' else 'learner:' end || s.id as recipient_key,
        case fl.relation when 'parent' then 'Parent de ' || s.full_name else s.full_name end as label,
        s.id as sid, s.full_name, fl.relation
      from public.groups g
      join public.enrollments e on e.group_id = g.id and e.status in ('Validated', 'Trial')
      join public.students s on s.id = e.student_id
      join public.family_links fl on fl.student_id = s.id and fl.status = 'active'
      join public.profiles p on p.id = fl.profile_id
        and p.role = case fl.relation when 'parent' then 'parent' else 'student' end
      where v_role = 'teacher' and g.teacher_id = v_teacher and portal_security.teacher_sees(s.id, g.id)
      order by s.id, fl.relation) k
  ) x
  limit 200;
end $$;

create or replace function public.portal_send_message(p_recipient_key text, p_subject text, p_body text,
  p_reply_to_id uuid default null, p_student_id uuid default null) returns uuid[]
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_role text := public.get_my_role(); v_me public.profiles%rowtype; v_teacher uuid := public.get_my_teacher_id();
  v_kind text; v_target uuid; v_student uuid; v_candidates uuid[]; v_from_name text; v_to_name text;
  v_recipients uuid[]; v_ids uuid[] := '{}'::uuid[]; v_original public.messages%rowtype; v_id uuid; rid uuid;
  v_subject text := btrim(coalesce(p_subject, '')); v_body text := btrim(coalesce(p_body, ''));
begin
  if v_role is null or v_role not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  select * into v_me from public.profiles where id = auth.uid();
  if char_length(v_subject) not between 1 and 200 or char_length(v_body) not between 1 and 4000 then
    perform portal_security.fail('invalid_message', '22023', 'Objet (200) et message (4000) sont requis.');
  end if;
  if not public.consume_rate_limit('email_send:minute') or not public.consume_rate_limit('email_send:hour') then
    perform portal_security.fail('rate_limited', '42501', 'Trop de messages. Patientez avant de réessayer.');
  end if;

  if p_reply_to_id is not null then
    select * into v_original from public.messages m where m.id = p_reply_to_id and m.recipient_profile_id = auth.uid()
      and portal_security.caller_sees_row(m.student_id);
    if v_original.id is null or v_original.sender_profile_id is null then
      perform portal_security.fail('no_linked_account', '42501', 'Ce message ne peut pas recevoir de réponse.');
    end if;
    v_recipients := array[v_original.sender_profile_id];
    v_student := v_original.student_id;
    v_to_name := v_original.from_name;
  else
    v_kind := split_part(coalesce(p_recipient_key, ''), ':', 1);
    if v_kind <> 'office' then
      begin v_target := nullif(split_part(p_recipient_key, ':', 2), '')::uuid;
      exception when invalid_text_representation then v_target := null; end;
      if v_target is null then
        perform portal_security.fail('invalid_recipient', '22023', 'Destinataire inconnu.');
      end if;
    end if;
    if v_kind = 'office' then
      v_recipients := array_remove(array[portal_security.office_profile()], null);
      if cardinality(v_recipients) = 0 then
        perform portal_security.fail('office_not_configured', '42501', 'L’accueil n’est pas encore joignable par messagerie.');
      end if;
      v_to_name := 'Accueil ' || centre_security.short_name();
      if v_role = 'teacher' then
        if p_student_id is not null and not portal_security.teacher_sees(p_student_id, null) then
          perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas dans vos groupes.');
        end if;
        v_student := p_student_id;
      else
        select array_agg(x) into v_candidates from public.get_visible_student_ids() x;
      end if;
    elsif v_kind = 'teacher' and v_role in ('parent', 'student') then
      select array_agg(distinct v.sid) into v_candidates from public.get_visible_student_ids() v(sid)
      where portal_security.teacher_member(v_target, v.sid);
      if coalesce(cardinality(v_candidates), 0) = 0 then
        perform portal_security.fail('invalid_recipient', '42501', 'Cet enseignant n’enseigne pas à vos apprenants.');
      end if;
      select array_agg(p.id) into v_recipients from public.profiles p where p.linked_teacher_id = v_target and p.role = 'teacher';
      v_to_name := (select t.full_name from public.teachers t where t.id = v_target);
    elsif v_kind in ('parent', 'learner') and v_role = 'teacher' then
      if not portal_security.teacher_sees(v_target, null) then
        perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas dans vos groupes.');
      end if;
      v_student := v_target;
      select array_agg(fl.profile_id order by fl.profile_id) into v_recipients from public.family_links fl
      join public.profiles p on p.id = fl.profile_id
      where fl.student_id = v_target and fl.status = 'active'
        and fl.relation = case v_kind when 'parent' then 'parent' else 'self' end
        and p.role = case v_kind when 'parent' then 'parent' else 'student' end;
      v_to_name := (select case v_kind when 'parent' then 'Parent de ' || s.full_name else s.full_name end
        from public.students s where s.id = v_target);
    else
      perform portal_security.fail('invalid_recipient', '22023', 'Destinataire inconnu.');
    end if;
    -- A family sender names the learner the message is about.
    if v_role in ('parent', 'student') then
      if p_student_id is not null then
        if not p_student_id = any(coalesce(v_candidates, '{}'::uuid[])) then
          perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas lié à votre compte.');
        end if;
        v_student := p_student_id;
      elsif coalesce(cardinality(v_candidates), 0) = 1 then
        v_student := v_candidates[1];
      else
        perform portal_security.fail('student_required', '22023', 'Choisissez l’apprenant concerné.');
      end if;
    end if;
  end if;
  if coalesce(cardinality(v_recipients), 0) = 0 then
    perform portal_security.fail('no_linked_account', '42501', 'Ce destinataire n’a pas de compte : message impossible.');
  end if;

  v_from_name := case v_role
    when 'teacher' then (select t.full_name from public.teachers t where t.id = v_teacher)
    when 'parent' then 'Parent de ' || (select portal_security.first_name(s.full_name) from public.students s where s.id = v_student)
    else (select s.full_name from public.students s where s.id = v_student) end;
  foreach rid in array v_recipients loop
    insert into public.messages(from_user_email, from_name, to_user_email, to_name, subject, body, type, student_id, read, reply_to_id)
    values (v_me.email, coalesce(v_from_name, centre_security.short_name()), (select p.email from public.profiles p where p.id = rid),
      v_to_name, v_subject, v_body, 'message', v_student, false, p_reply_to_id)
    returning id into v_id;
    if (select m.recipient_profile_id from public.messages m where m.id = v_id) is distinct from rid then
      perform portal_security.fail('no_linked_account', '42501', 'Ce destinataire n’a pas de compte lié : message impossible.');
    end if;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;

create or replace function public.portal_my_messages(p_box text, p_before timestamptz default null)
returns table(id uuid, created_at timestamptz, subject text, body text, read boolean, counterpart text,
  reply_to_id uuid, student_id uuid, can_reply boolean)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
#variable_conflict use_column
begin
  if public.get_my_role() is null or public.get_my_role() not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  if p_box is null or p_box not in ('inbox', 'sent') then
    perform portal_security.fail('invalid_box', '22023', 'Boîte inconnue.');
  end if;
  return query
  select m.id, m.created_at, m.subject, m.body, m.read,
    case when p_box = 'inbox' then coalesce(m.from_name, centre_security.short_name()) else coalesce(m.to_name, 'Destinataire') end,
    m.reply_to_id, m.student_id, p_box = 'inbox' and m.sender_profile_id is not null
  from public.messages m
  where (case when p_box = 'inbox' then m.recipient_profile_id else m.sender_profile_id end) = auth.uid()
    and portal_security.caller_sees_row(m.student_id)
    and (p_before is null or m.created_at < p_before)
  order by m.created_at desc, m.id desc
  limit 100;
end $$;

-- ── Privileges ───────────────────────────────────────────────────────────────
revoke all on function centre_security.text_ok(text, integer, boolean), centre_security.name_ok(text, integer),
  centre_security.email_ok(text), centre_security.link_ok(text), centre_security.phone_ok(text),
  centre_security.domain_ok(text), centre_security.logo_signature_ok(bytea, text),
  centre_security.png_dimension(bytea, integer), centre_security.logo_has_alpha(bytea),
  centre_security.short_name(), centre_security.staff_email_domain(),
  public.get_centre_identity(), public.get_centre_logo(), public.set_centre_identity(jsonb, timestamptz),
  public.set_centre_logo(bytea, text, integer, integer, timestamptz), public.clear_centre_logo(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.get_centre_identity(), public.get_centre_logo() to service_role;
grant execute on function public.set_centre_identity(jsonb, timestamptz),
  public.set_centre_logo(bytea, text, integer, integer, timestamptz), public.clear_centre_logo(timestamptz) to authenticated;

notify pgrst, 'reload schema';

commit;
