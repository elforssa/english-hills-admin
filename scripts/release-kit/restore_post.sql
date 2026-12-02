-- Run after restore.sql (as supabase_admin), in this order, to bring a restored copy level with Production:
--   1. psql -f restore_post.sql            (triggers the app put on platform tables; not carried by the CLI schema dump)
--   2. load supabase_migrations.schema_migrations from ledger.json (not in the dump)
--   3. python3 -I gen_privilege_alignment.py privileges_before.json <copy snapshot from q_privileges.sql> > align.sql; psql -f align.sql
--      (table and sequence privileges and the public default privileges are not carried faithfully by the CLI schema dump)
-- Proven on the private copy of 2026-11-30: afterwards privileges equal Production exactly, and the
-- app triggers on auth/storage tables equal Production (the storage lifecycle triggers are Supabase's own and follow the platform version).
begin;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();
create trigger receptionist_no_truncate before truncate on storage.buckets for each statement execute function role_security.block_receptionist_truncate();
create trigger receptionist_no_truncate before truncate on storage.buckets_analytics for each statement execute function role_security.block_receptionist_truncate();
create trigger receptionist_no_truncate before truncate on storage.objects for each statement execute function role_security.block_receptionist_truncate();
commit;
