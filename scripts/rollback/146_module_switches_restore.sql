-- Restore for migration 146 (module switches, plan MSW-r2). Run only with its own owner
-- approval, and only AFTER the application is reverted: the new build fails closed without
-- the table (every real role gets the « Connexion impossible » page).
--
-- What it does: drops public.set_module_switch, public.get_module_switches, the schema
-- module_security with module_security.is_on, and the table public.center_modules (its eight
-- rows are switch states only; no module data lives there). Activity-log entries written by
-- set_module_switch stay. It changes no other object.
-- It does NOT remove ledger row 146; a forward migration must bring repository and database
-- back to the same shape before any other release.
-- It refuses, changing nothing, unless 146 is applied. No psql-only command.
begin;

set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.center_modules') is null then
    raise exception 'Restore 146: migration 146 is not applied (public.center_modules is absent)' using errcode = '55000';
  end if;
end $$;

drop function public.set_module_switch(text, boolean, timestamptz);
drop function public.get_module_switches();
drop function module_security.is_on(text);
drop schema module_security;
drop table public.center_modules;

notify pgrst, 'reload schema';

commit;
