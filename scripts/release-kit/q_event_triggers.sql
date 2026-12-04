set transaction read only;
select current_setting('transaction_read_only') as ro, (select jsonb_agg(jsonb_build_array(evtname, evtevent, evtfoid::regproc::text, evtenabled) order by evtname) from pg_event_trigger) as r;
