#!/usr/bin/env python3
"""Editable lists (plan EDL-r2, migration 149, security point 9): local-only cross-session races.

Two PostgreSQL sessions, both orders, for every list:

- An item deleted while it is first used (a programme on a learner file, a level name on a learner
  file, an age band on a learner file, a term on a group, a level on a teacher's list):
    * first use in flight, then the director's delete: the delete waits on the row the first use
      locked, then refuses (in use), or, for a level name, removes the programme's level and keeps
      the name (the name stays protected: the learner file or the teacher's list holds it);
    * delete in flight, then the first use: the first use waits, then is refused (its link, or the
      teacher's guard for the list of levels, which has no link).
  Neither order ends in a deadlock, and no row ever holds a value that is not in its list.
- A level removed from a programme while that pair is first used (reception's group form, whose
  level rule reads the pair without a lock): neither session waits and both succeed, in both
  orders. The outcome is the one the plan names: a group whose level is a known name, still
  protected by its link, but no longer a level of its programme.

Synthetic items and rows of this run are removed at the end (the journal entries stay).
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

PORT = os.environ.get('LISTS_CONCURRENCY_PORT', '54322')
assert_local_stack(db_port=PORT)  # this checkout's stack only, before any statement
ARGS = ['psql', '-X', '-qAt', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
ENV = {**os.environ, 'PGPASSWORD': 'postgres'}
run = uuid.uuid4().hex[:8]
DIRECTOR, RECEPTION = str(uuid.uuid4()), str(uuid.uuid4())
RACE = 0
GATE = 74914901  # advisory key: the first session keeps its transaction open until the gate opens
P = f'Race {run}'  # a programme of this run


def sql(text, check=True, app=None):
    env = {**ENV, 'PGAPPNAME': app} if app else ENV
    result = subprocess.run(ARGS, input=text, text=True, capture_output=True, env=env, timeout=120)
    if check and result.returncode:
        raise AssertionError(result.stderr)
    return result


def value(text):
    return sql(text).stdout.strip()


def q(s):
    return "'" + s.replace("'", "''") + "'"


def as_user(uid):
    return (f"select set_config('request.jwt.claims', '{json.dumps({'sub': uid, 'role': 'authenticated'})}', true) is null;\n"
            f"select set_config('request.jwt.claim.sub', '{uid}', true) is null;\nset local role authenticated;\n")


def director(body):
    return as_user(DIRECTOR) + body


def session(body, app, hold=False):
    tail = f"select pg_advisory_xact_lock_shared({GATE});\n" if hold else ''
    return sql(f"begin;\n{body}\n{tail}commit;\n", check=False, app=app)


class Gate:
    """A controller session holding the advisory key: the first session waits on it, inside its transaction."""

    def __enter__(self):
        self.proc = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**ENV, 'PGAPPNAME': f'edl-{run}-gate'})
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


def race(first, second, label, second_waits=True):
    """first holds its transaction at the gate; second starts and must wait on a lock (or, for a pair, must
    finish without waiting); then the gate opens."""
    global RACE
    RACE += 1
    a, b = f'edl-{run}-{RACE}a', f'edl-{run}-{RACE}b'
    with concurrent.futures.ThreadPoolExecutor(2) as pool, Gate() as gate:
        fa = pool.submit(session, first, a, True)
        if not holding(a):
            raise AssertionError(f'{label}: the first session holds its transaction: {fa.result().stderr if fa.done() else "still running"}')
        fb = pool.submit(session, second, b)
        if second_waits:
            if not waits(b):
                rb = fb.result()
                raise AssertionError(f'{label}: the second session waits on a lock: out={rb.stdout!r} err={rb.stderr!r}')
            assert not fb.done(), f'{label}: still waiting'
        else:
            rb = fb.result(timeout=30)
            assert not fa.done(), f'{label}: the first session is still in flight when the second ends'
        gate.open()
        ra, rb = fa.result(), fb.result()
    for r in (ra, rb):
        assert '40P01' not in r.stderr and 'deadlock' not in r.stderr, f'{label}: deadlock: {r.stderr}'
    return ra, rb


def version(table, key, col):
    return value(f"select version from public.{table} where {col} = {q(key)}")


def pver(code):
    return version('programmes', code, 'code')


def lver(programme, level):
    return value(f"select version from public.programme_levels where programme_code = {q(programme)} and level = {q(level)}")


# ── Items of this run, made by the director ─────────────────────────────────
sql(f"""insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('{DIRECTOR}', 'edl-race-d-{run}@example.invalid', 'authenticated', 'authenticated', now(), now()),
  ('{RECEPTION}', 'edl-race-r-{run}@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '{DIRECTOR}';
  update public.profiles set role = 'receptionist', full_name = 'Synthetic reception' where id = '{RECEPTION}';""")


def new_programme(code):
    sql('begin;\n' + director(f"select public.catalogue_add_programme('{json.dumps({'label': code, 'audience': 'tous'})}');") + '\ncommit;')


def new_level(programme, level):
    sql('begin;\n' + director(f"select public.catalogue_add_level({q(programme)}, {pver(programme)}, {q(level)});") + '\ncommit;')


def new_band(code):
    sql('begin;\n' + director(f"select public.catalogue_add_age_band('{json.dumps({'label': code, 'min_age': 30, 'max_age': 40})}');") + '\ncommit;')


def new_term(name):
    sql('begin;\n' + director(f"select public.catalogue_add_term('{json.dumps({'name': name})}');") + '\ncommit;')


def student(name, **cols):
    names = ', '.join(['full_name', *cols])
    vals = ', '.join([q(name), *(q(v) for v in cols.values())])
    return f"insert into public.students({names}) values ({vals});"


def count(text):
    return int(value(text))


try:
    # 1. A programme deleted while it is first used (a learner file).
    for order in ('use first', 'delete first'):
        code = f'{P} prog {order[0]}'
        new_programme(code)
        use = student(f'Race learner {run} {order}', session_type=code)
        delete = director(f"select public.catalogue_delete_programme({q(code)}, {pver(code)});")
        if order == 'use first':
            ra, rb = race(use, delete, f'programme, {order}')
            assert ra.returncode == 0, ra.stderr
            assert rb.returncode != 0 and 'utilisé' in rb.stderr, rb.stderr
        else:
            ra, rb = race(delete, use, f'programme, {order}')
            assert ra.returncode == 0, ra.stderr
            assert rb.returncode != 0 and 'students_session_type_fkey' in rb.stderr, rb.stderr
        assert count(f"select count(*) from public.students s where s.full_name like 'Race learner {run}%' and not exists "
                     "(select 1 from public.programmes p where p.code = s.session_type)") == 0, 'no learner holds a programme outside the list'
        print(f'PASS programme deleted while first used ({order}): the second waits, then is refused; no deadlock')

    # 2. An age band deleted while it is first used.
    for order in ('use first', 'delete first'):
        code = f'Race band {run} {order[0]}'
        new_band(code)
        use = student(f'Race band learner {run} {order}', age_category=code)
        delete = director(f"select public.catalogue_delete_age_band({q(code)}, {version('age_bands', code, 'code')});")
        first, second = (use, delete) if order == 'use first' else (delete, use)
        ra, rb = race(first, second, f'band, {order}')
        assert ra.returncode == 0, ra.stderr
        assert rb.returncode != 0, rb.stdout
        assert ('utilisé' in rb.stderr) if order == 'use first' else ('students_age_category_fkey' in rb.stderr), rb.stderr
        print(f'PASS age band deleted while first used ({order}): the second waits, then is refused; no deadlock')

    # 3. A term deleted while it is first used (a group).
    for order in ('use first', 'delete first'):
        name = f'Race term {run} {order[0]}'
        new_term(name)
        use = f"insert into public.groups(name, session_type, niveau, terme) values ('Race group {run} {order}', 'Other', 'A1', {q(name)});"
        delete = director(f"select public.catalogue_delete_term({q(name)}, {version('terms', name, 'name')});")
        first, second = (use, delete) if order == 'use first' else (delete, use)
        ra, rb = race(first, second, f'term, {order}')
        assert ra.returncode == 0, ra.stderr
        assert rb.returncode != 0, rb.stdout
        assert ('utilisé' in rb.stderr) if order == 'use first' else ('groups_terme_fkey' in rb.stderr), rb.stderr
        print(f'PASS term deleted while first used ({order}): the second waits, then is refused; no deadlock')

    # 4. A level name deleted (its programme's last level removed) while it is first used: a learner file
    #    and a teacher's list (no link: the teacher's guard locks the name, key share, before it checks).
    code = f'{P} levels'
    new_programme(code)
    for target in ('learner', 'teacher'):
        for order in ('use first', 'delete first'):
            level = f'Race {target} {run} {order[0]}'
            new_level(code, level)
            if target == 'learner':
                use = student(f'Race level learner {run} {order}', niveau_cefr=level)
            else:
                use = (f"insert into public.teachers(full_name, email, niveaux_autorises) values ('Race teacher {run} {order}', "
                       f"'edl-race-t-{run}-{order[0]}@example.invalid', array[{q(level)}]);")
            remove = director(f"select public.catalogue_remove_level({q(code)}, {q(level)}, {lver(code, level)});")
            first, second = (use, remove) if order == 'use first' else (remove, use)
            ra, rb = race(first, second, f'level name on a {target}, {order}')
            name_kept = count(f"select count(*) from public.levels where name = {q(level)}") == 1
            pair_kept = count(f"select count(*) from public.programme_levels where programme_code = {q(code)} and level = {q(level)}") == 1
            if order == 'use first':
                # The removal waits for the first use, removes the programme's level, and keeps the name the row holds.
                assert ra.returncode == 0 and rb.returncode == 0, ra.stderr + rb.stderr
                assert name_kept and not pair_kept, (name_kept, pair_kept)
            else:
                assert ra.returncode == 0, ra.stderr
                assert rb.returncode != 0, rb.stdout
                hint = 'students_niveau_cefr_fkey' if target == 'learner' else 'Niveau inconnu'
                assert hint in rb.stderr, rb.stderr
                assert not name_kept and not pair_kept
            assert count(f"select count(*) from public.students s where s.full_name like 'Race level learner {run}%' and not exists "
                         "(select 1 from public.levels l where l.name = s.niveau_cefr)") == 0
            assert count(f"select count(*) from public.teachers t, unnest(t.niveaux_autorises) x where t.full_name like 'Race teacher {run}%' "
                         "and not exists (select 1 from public.levels l where l.name = x)") == 0, 'no teacher holds an unknown level'
            print(f'PASS level name on a {target} deleted while first used ({order}): the second waits; '
                  + ('the programme level goes, the name stays (held by the row)' if order == 'use first' else 'the first use is refused') + '; no deadlock')

    # 5. A level removed from a programme while that pair is first used (reception's group form).
    #    The shared name A1 stays (other programmes hold it). No lock is shared: both pass, in both orders.
    for order in ('use first', 'remove first'):
        code = f'{P} pair {order[0]}'
        new_programme(code)
        new_level(code, 'A1')
        use = as_user(RECEPTION) + (f"select public.save_receptionist_group('{uuid.uuid4()}', null, '{json.dumps({'name': f'Race pair group {run} {order}', 'session_type': code, 'niveau': 'A1', 'annee': '2026-2027', 'capacite_max': 10})}');")
        remove = director(f"select public.catalogue_remove_level({q(code)}, 'A1', {lver(code, 'A1')});")
        first, second = (use, remove) if order == 'use first' else (remove, use)
        ra, rb = race(first, second, f'pair, {order}', second_waits=False)
        assert ra.returncode == 0 and rb.returncode == 0, ra.stderr + rb.stderr
        assert count(f"select count(*) from public.groups where name = 'Race pair group {run} {order}' and session_type = {q(code)} and niveau = 'A1'") == 1
        assert count(f"select count(*) from public.programme_levels where programme_code = {q(code)} and level = 'A1'") == 0
        assert count("select count(*) from public.levels where name = 'A1'") == 1, 'the name stays known and linked'
        print(f'PASS pair removed while first used ({order}): no wait, both pass; the group keeps a known level that is no longer its programme\'s (the named outcome)')
finally:
    sql(f"""begin;
      set local session_replication_role = replica;
      delete from public.students where full_name like 'Race %{run}%';
      delete from public.groups where name like 'Race %{run}%';
      delete from public.teachers where full_name like 'Race teacher {run}%';
      delete from public.programme_levels where programme_code like '{P}%';
      delete from public.levels l where (l.name like 'Race %{run}%') and not exists (select 1 from public.programme_levels pl where pl.level = l.name);
      delete from public.programmes where code like '{P}%';
      delete from public.age_bands where code like 'Race band {run}%';
      delete from public.terms where name like 'Race term {run}%';
      delete from auth.users where id in ('{DIRECTOR}', '{RECEPTION}');
      commit;""", check=False)
print('PASS editable lists concurrency (both orders, every list, the pair outcome)')
