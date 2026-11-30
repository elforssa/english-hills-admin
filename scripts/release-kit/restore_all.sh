#!/bin/bash
# Full restore of this backup into an EMPTY local Supabase database, then the three steps that bring it level
# with Production. Usage: restore_all.sh <port> <workdir for intermediate files>
set -euo pipefail
PORT=$1; W=$2; K=$(cd "$(dirname "$0")" && pwd)
A="postgresql://supabase_admin:postgres@127.0.0.1:$PORT/postgres"; P="postgresql://postgres:postgres@127.0.0.1:$PORT/postgres"
cd "$K"
psql "$A" --single-transaction -v ON_ERROR_STOP=1 -f restore.sql > "$W/restore.log" 2>&1
psql "$A" -q -v ON_ERROR_STOP=1 -f restore_post.sql
python3 -I - "$K/ledger.json" "$W/ledger_rows.json" <<'PY'
import json,sys
rows=json.load(open(sys.argv[1]))['rows']
for r in rows: r.pop('ro',None)
open(sys.argv[2],'w').write(json.dumps(rows)+'\n')
PY
psql "$P" -q -v ON_ERROR_STOP=1 <<SQL
begin;
create schema if not exists supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[]);
create temp table j(d jsonb);
\copy j(d) from '$W/ledger_rows.json' with (format csv, quote e'\x01', delimiter e'\x02')
insert into supabase_migrations.schema_migrations select * from jsonb_populate_recordset(null::supabase_migrations.schema_migrations, (select d from j));
commit;
SQL
psql "$P" -1 -At -v ON_ERROR_STOP=1 -f q_privileges.sql | tail -1 > "$W/privileges_copy_before_align.json"
python3 -I gen_privilege_alignment.py privileges_before.json "$W/privileges_copy_before_align.json" > "$W/align.sql"
psql "$A" -q -v ON_ERROR_STOP=1 -f "$W/align.sql"
psql "$P" -1 -At -v ON_ERROR_STOP=1 -f q_privileges.sql | tail -1 > "$W/privileges_copy.json"
python3 -I cmp_privileges.py privileges_before.json "$W/privileges_copy.json"
