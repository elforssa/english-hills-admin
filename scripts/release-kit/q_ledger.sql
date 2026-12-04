set transaction read only;
select current_setting('transaction_read_only') ro, version, name, statements, created_by, idempotency_key, rollback from supabase_migrations.schema_migrations order by version;
