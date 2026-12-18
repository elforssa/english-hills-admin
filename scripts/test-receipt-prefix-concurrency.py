#!/usr/bin/env python3
"""Receipt prefix against receipt issue (plan RTP-r1, migration 148; review notes 1 and 2):
local-only cross-session races.

Two PostgreSQL sessions hold real row locks. In every case the second session must wait for
the first (seen in pg_stat_activity as a Lock wait), then end without deadlock (40P01):

- Issue first, then « Enregistrer » (set_receipt_settings) with a new prefix: the command waits
  for the payment's transaction, then sees its receipt and refuses (receipts.prefix_locked).
  The receipt carries the old prefix.
- « Enregistrer » with a new prefix first, then an issue: the issue waits on the counter row and
  numbers with the new prefix.
- The same two orders with a direct owner UPDATE of the settings row, and with a DELETE of the
  row (delete-and-reinsert): the statement-level trigger takes the counter row before the
  settings row, so the issue and the direct write serialise the same way.
- An UPDATE that touches no settings row still waits for an issue in flight (the counter row is
  taken by the statement trigger, before any settings row: one lock order, review note 2).
- Lock order with three sessions: a direct UPDATE holds the counter row, the command waits on
  the counter row (not on the settings row), and an issue queues behind; all end without
  deadlock.

Needs a database with no receipt (the prefix is fixed once a receipt exists). Removes this run's
receipts (local clean-up switch) and puts back the counter value and the settings row.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.local_stack import assert_local_stack  # noqa: E402

PORT = os.environ.get('RECEIPT_CONCURRENCY_PORT', '54322')
assert_local_stack(db_port=PORT)  # this checkout's stack only, before any statement
ARGS = ['psql', '-X', '-qAt', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
ENV = {**os.environ, 'PGPASSWORD': 'postgres'}
run = uuid.uuid4().hex[:8]
DIRECTOR = str(uuid.uuid4())
RACE = 0
GATE = 74814801  # advisory key: the first session keeps its transaction open until the gate opens


def sql(text, check=True, app=None):
    env = {**ENV, 'PGAPPNAME': app} if app else ENV
    result = subprocess.run(ARGS, input=text, text=True, capture_output=True, env=env, timeout=120)
    if check and result.returncode:
        raise AssertionError(result.stderr)
    return result


def value(text):
    return sql(text).stdout.strip()


ISSUE = f"""insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Synthétique {run}', current_date, 10, 10, 'Espèces', 'skipped') returning receipt_number;"""


def as_director():
    return (f"select set_config('request.jwt.claims', '{json.dumps({'sub': DIRECTOR, 'role': 'authenticated'})}', true) is null;\n"
            f"select set_config('request.jwt.claim.sub', '{DIRECTOR}', true) is null;\nset local role authenticated;\n")


def command(prefix):
    return as_director() + (f"select public.set_receipt_settings('{json.dumps({'number_prefix': prefix})}'::jsonb, "
                            "(select updated_at from public.get_receipt_settings()));")


OWNER_UPDATE = lambda prefix: f"update public.receipt_settings set number_prefix = '{prefix}' where singleton;"  # noqa: E731
OWNER_REINSERT = lambda prefix: ("delete from public.receipt_settings; insert into public.receipt_settings(number_prefix, header_line1, header_line2) "  # noqa: E731
                                 f"values ('{prefix}', 'Language Center', 'Centre Almaz, Casablanca');")
NO_ROW_UPDATE = "update public.receipt_settings set header_line2 = header_line2 where false;"


def session(body, app, hold=False):
    tail = f"select pg_advisory_xact_lock_shared({GATE});\n" if hold else ''
    return sql(f"begin;\n{body}\n{tail}commit;\n", check=False, app=app)


class Gate:
    """A controller session holding the advisory key: the first session waits on it, inside its transaction."""

    def __enter__(self):
        self.proc = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**ENV, 'PGAPPNAME': f'rtp-{run}-gate'})
        self.proc.stdin.write(f"select pg_advisory_lock({GATE});\nselect 'held';\n")
        self.proc.stdin.flush()
        assert self.proc.stdout.readline().strip() == '', 'advisory lock result'
        assert self.proc.stdout.readline().strip() == 'held'
        return self

    def open(self):
        if self.proc.poll() is None:
            self.proc.stdin.write(f"select pg_advisory_unlock({GATE});\n")
            self.proc.stdin.close()
            self.proc.wait(timeout=60)

    def __exit__(self, *exc):
        self.open()


def waits(app, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if value(f"select count(*) from pg_stat_activity where application_name = '{app}' and wait_event_type = 'Lock'") == '1':
            return True
        time.sleep(0.05)
    return False


def holding(app, timeout=30):
    """The session has done its work and now waits at the gate (an advisory lock wait)."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        if value(f"""select count(*) from pg_stat_activity s join pg_locks l on l.pid = s.pid
            where s.application_name = '{app}' and l.locktype = 'advisory' and not l.granted""") == '1':
            return True
        time.sleep(0.05)
    return False


def race(first, second, label):
    """first holds its transaction at the gate; second starts, must wait on a lock; then the gate opens."""
    global RACE
    RACE += 1
    a, b = f'rtp-{run}-{RACE}a', f'rtp-{run}-{RACE}b'
    with concurrent.futures.ThreadPoolExecutor(2) as pool, Gate() as gate:
        fa = pool.submit(session, first, a, True)
        if not holding(a):
            raise AssertionError(f'{label}: the first session holds its transaction: {fa.result().stderr if fa.done() else "still running"}')
        fb = pool.submit(session, second, b)
        if not waits(b):
            rb = fb.result()
            raise AssertionError(f'{label}: the second session waits on a lock: out={rb.stdout!r} err={rb.stderr!r} first_done={fa.done()}')
        gate.open()
        ra, rb = fa.result(), fb.result()
    for r in (ra, rb):
        assert '40P01' not in r.stderr and 'deadlock' not in r.stderr, f'{label}: deadlock: {r.stderr}'
    return ra, rb


def number_of(result):
    lines = [line for line in result.stdout.split('\n') if line.startswith(('EH-', 'ATL-', 'EHB-'))]
    assert len(lines) == 1, result.stdout + result.stderr
    return lines[0]


def prefix():
    return value('select number_prefix from public.receipt_settings where singleton')


def reset():
    """Remove this run's receipts, put back the counter value and the starting prefix."""
    sql(f"""begin;
      set local english_hills.receipt_test_cleanup = 'on';
      delete from public.receipts where nom_prenom = 'Apprenant Synthétique {run}';
      update public.receipt_number_counters set last_value = {COUNTER} where series = 'EH';
      update public.receipt_settings set number_prefix = 'EH' where singleton and number_prefix <> 'EH';
      commit;""")
    assert value('select count(*) from public.receipts') == '0'
    assert prefix() == 'EH'


assert value('select count(*) from public.receipts') == '0', 'run on a database with no receipt (the prefix is fixed once a receipt exists)'
assert prefix() == 'EH', 'the settings row carries the starting prefix'
COUNTER = int(value("select last_value from public.receipt_number_counters where series = 'EH'"))
SETTINGS = value("select to_jsonb(s)::text from public.receipt_settings s")
YEAR = value("select to_char(public.business_date(clock_timestamp()), 'YYYY')")
sql(f"""insert into auth.users(id, email, aud, role, created_at, updated_at)
  values ('{DIRECTOR}', 'rtp-race-{run}@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '{DIRECTOR}';""")
try:
    nxt = lambda p: f"{p}-{YEAR}-{COUNTER + 1:05d}"  # noqa: E731

    # 1. Issue first, then the command: the command waits, then refuses.
    ra, rb = race(ISSUE, command('ATL'), 'issue then command')
    assert ra.returncode == 0 and number_of(ra) == nxt('EH'), ra.stderr
    assert rb.returncode != 0 and 'Le préfixe ne change plus' in rb.stderr, rb.stderr
    assert prefix() == 'EH'
    print('PASS issue in flight, then « Enregistrer » with a new prefix: waits, then refuses (prefix locked); the receipt keeps EH')
    reset()

    # 2. The command first, then an issue: the issue waits and numbers with the new prefix.
    ra, rb = race(command('ATL'), ISSUE, 'command then issue')
    assert ra.returncode == 0, ra.stderr
    assert rb.returncode == 0 and number_of(rb) == nxt('ATL'), rb.stdout + rb.stderr
    print('PASS « Enregistrer » with a new prefix in flight, then an issue: waits, then numbers ATL-…')
    reset()

    # 3. Direct owner writes, both orders: UPDATE, and DELETE + re-INSERT (review note 1).
    for name, write in (('UPDATE', OWNER_UPDATE), ('delete-and-reinsert', OWNER_REINSERT)):
        ra, rb = race(ISSUE, write('ATL'), f'issue then owner {name}')
        assert ra.returncode == 0 and number_of(ra) == nxt('EH'), ra.stderr
        assert rb.returncode != 0 and 'Le préfixe ne change plus' in rb.stderr, rb.stderr
        assert prefix() == 'EH'
        reset()
        ra, rb = race(write('ATL'), ISSUE, f'owner {name} then issue')
        assert ra.returncode == 0, ra.stderr
        assert rb.returncode == 0 and number_of(rb) == nxt('ATL'), rb.stdout + rb.stderr
        reset()
        print(f'PASS direct owner {name}, both orders: serialised on the counter row, refused after the receipt, used by the next issue')

    # 4. An UPDATE that touches no settings row still waits for an issue (statement trigger: counter first).
    ra, rb = race(ISSUE, NO_ROW_UPDATE, 'issue then a no-row update')
    assert ra.returncode == 0 and rb.returncode == 0, ra.stderr + rb.stderr
    reset()
    print('PASS an UPDATE touching no settings row waits on the counter row: the counter is taken before any settings row')

    # 5. Lock order, three sessions: a direct UPDATE holds the counter row (statement trigger) and the
    #    settings row; the command waits on the counter row; an issue queues behind. No deadlock.
    a, b, c = f'rtp-{run}-3a', f'rtp-{run}-3b', f'rtp-{run}-3c'
    with concurrent.futures.ThreadPoolExecutor(3) as pool, Gate() as gate:
        fa = pool.submit(session, OWNER_UPDATE('EHB'), a, True)
        assert holding(a)
        fb = pool.submit(session, command('ATL'), b)
        assert waits(b), 'the command waits'
        lock = value(f"""select l.locktype || ':' || coalesce(c.relname, '') from pg_locks l join pg_stat_activity s on s.pid = l.pid
          left join pg_class c on c.oid = l.relation where s.application_name = '{b}' and not l.granted""")
        assert lock in ('transactionid:', 'tuple:receipt_number_counters'), f'the command waits on the counter row, not the settings row: {lock}'
        fc = pool.submit(session, ISSUE, c)
        assert waits(c), 'the issue waits'
        gate.open()
        ra, rb, rc = fa.result(), fb.result(), fc.result()
    for r in (ra, rb, rc):
        assert '40P01' not in r.stderr and 'deadlock' not in r.stderr, r.stderr
    assert ra.returncode == 0, ra.stderr
    # The command read the expected version before the UPDATE committed: it refuses as stale, or changes the prefix.
    assert rb.returncode == 0 or 'receipts.stale' in rb.stderr or 'PT409' in rb.stderr or 'modifiés' in rb.stderr, rb.stderr
    assert rc.returncode == 0 and number_of(rc).startswith(('EHB-', 'ATL-')), rc.stdout + rc.stderr
    reset()
    print('PASS three sessions: direct UPDATE, then the command waiting on the counter row, then an issue: no deadlock')
finally:
    sql(f"""begin;
      set local english_hills.receipt_test_cleanup = 'on';
      delete from public.receipts where nom_prenom = 'Apprenant Synthétique {run}';
      update public.receipt_number_counters set last_value = {COUNTER} where series = 'EH';
      update public.receipt_settings s set number_prefix = j.number_prefix, header_line1 = j.header_line1, header_line2 = j.header_line2,
        updated_at = j.updated_at, updated_by = j.updated_by
        from jsonb_populate_record(null::public.receipt_settings, '{SETTINGS}'::jsonb) j where s.singleton;
      commit;""")
    # The journal rows the command wrote and the synthetic director (best effort: the journal may refuse deletes).
    # The synthetic director may be the database's only one: removed under the local teardown guard
    # (as scripts/test-course-close-concurrency.py does).
    sql(f"""begin;
      delete from public.activity_log where actor_id = '{DIRECTOR}';
      alter table public.profiles disable trigger role_security_guard;
      delete from auth.users where id = '{DIRECTOR}';
      update role_security.director_guard set director_count = (select count(*) from public.profiles where role = 'director');
      alter table public.profiles enable trigger role_security_guard;
      commit;""")
assert value('select count(*) from public.receipts') == '0'
assert value("select to_jsonb(s)::text from public.receipt_settings s") == SETTINGS, 'the settings row is back'
print('PASS receipt prefix against receipt issue: every second session waits, no deadlock (migration 148)')
