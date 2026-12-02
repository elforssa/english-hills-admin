-- Restore of the pre-143 backup into an EMPTY Supabase database (run from this folder, one transaction):
--   psql "<url as a superuser, e.g. supabase_admin>" --single-transaction -v ON_ERROR_STOP=1 -f restore.sql
-- Production's NOT VALID check constraints (legacy e-mail case) are held off during the data load and re-added NOT VALID.
\i roles.sql
\i schema.sql
create temp table eh_notvalid as
  select c.conrelid::regclass::text rel, c.conname, pg_get_constraintdef(c.oid) def
  from pg_constraint c where c.contype='c' and not c.convalidated;
do $$ declare r record; begin
  for r in select * from eh_notvalid loop execute format('alter table %s drop constraint %I', r.rel, r.conname); end loop;
end $$;
SET session_replication_role = replica;
\i data.sql
SET session_replication_role = origin;
do $$ declare r record; begin
  for r in select * from eh_notvalid loop execute format('alter table %s add constraint %I %s', r.rel, r.conname, r.def); end loop;
end $$;
select count(*) as not_valid_constraints_restored from eh_notvalid;
