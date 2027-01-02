#!/usr/bin/env python3
"""Cancelling an invitation (migration 153, plan GCI-r1): two-connection races, both orders.

Each pair runs on two separate PostgreSQL sessions. The first runs its command and keeps its transaction
open; the second starts and must wait (proved from pg_stat_activity: a lock wait), never deadlock; then the
first commits and the second finishes. Pairs, each in both orders:
  1. a cancellation against the invitee's acceptance (apply_pending_role): the first to commit wins, the
     other gets nothing (acceptance: no role; cancellation: PT409 portal.invitation_gone) (invariant 6);
  2. a cancellation against a new invitation of the same address (prepare_role_invitation);
  3. a cancellation against a role change of the same account (change_user_role): after the role change,
     the account holds its role and is never removed (stop condition 4 / invariant 4);
  4. two cancellations of the same line: one cancels, the other gets portal.invitation_gone.
No 40P01 (deadlock) anywhere. Synthetic fixtures are committed per case and removed at the end.
"""
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.local_stack import assert_local_stack  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
branch = subprocess.run(['git', 'branch', '--show-current'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
if not branch:
    assert os.environ.get('CI') == 'true' and os.environ.get('GITHUB_EVENT_NAME') == 'pull_request', 'Refusing detached HEAD outside pull-request CI'
    branch = os.environ.get('GITHUB_HEAD_REF', '').strip()
assert branch and branch not in ('main', 'master'), 'Refusing main or master; use an isolated feature branch'
PORT = os.environ.get('GCI_CONCURRENCY_PORT', '54322')
assert_local_stack(db_port=PORT)
ARGS = ['psql', '-X', '-qAt', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
ENV = {**os.environ, 'PGPASSWORD': 'postgres'}
RUN = uuid.uuid4().hex[:8]
DIRECTOR = str(uuid.uuid4())
DIRECTOR2 = str(uuid.uuid4())
created_users = [DIRECTOR, DIRECTOR2]
created_addresses = []


def q(item):
    return "'" + str(item).replace("'", "''") + "'"


def sql(text, check=True):
    result = subprocess.run(ARGS, input=text, text=True, capture_output=True, env=ENV, timeout=90)
    if check and result.returncode:
        raise AssertionError(result.stderr)
    return result


def value(text):
    return sql(text).stdout.strip()


def as_user(user, statement):
    return f"set local request.jwt.claim.sub={q(user)};set local role authenticated;{statement};reset role;"


def outcome(stdout, stderr, code):
    if code:
        sqlstate = re.search(r'ERROR:\s+([0-9A-Z]{5}):', stderr)
        hint = re.search(r'HINT:\s+(\S+)', stderr)
        return {'error': stderr, 'code': sqlstate and sqlstate.group(1), 'hint': hint and hint.group(1)}
    return {'ok': stdout.strip()}


class Holder:
    """Runs a statement as a user and keeps its transaction open."""
    def __init__(self, user, statement, app):
        self.proc = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                     env={**ENV, 'PGAPPNAME': app})
        self.proc.stdin.write('\\set VERBOSITY verbose\n' + f"begin;{as_user(user, statement)}select 'LOCK_READY';\n")
        self.proc.stdin.flush()
        self.first = ''
        while True:
            line = self.proc.stdout.readline()
            if line.strip() == 'LOCK_READY':
                break
            if self.proc.poll() is not None or line == '':
                raise AssertionError('holder failed: ' + self.proc.stderr.read())
            self.first += line

    def commit(self):
        self.proc.stdin.write('commit;\n')
        self.proc.stdin.close()
        self.proc.wait(timeout=60)
        err = self.proc.stderr.read()
        assert self.proc.returncode == 0, err
        return {'ok': self.first.strip()}


class Waiter:
    """Runs a statement as a user in its own transaction; expected to wait behind the holder."""
    def __init__(self, user, statement, app):
        self.app = app
        self.proc = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                     env={**ENV, 'PGAPPNAME': app})
        self.proc.stdin.write('\\set VERBOSITY verbose\n' + f"set lock_timeout = '30s';begin;{as_user(user, statement)}commit;\n")
        self.proc.stdin.close()

    def waits(self):
        for _ in range(100):
            state = value(f"select coalesce(wait_event_type, '') from pg_stat_activity where application_name = {q(self.app)} and state = 'active'")
            if state == 'Lock':
                return True
            if self.proc.poll() is not None:
                return False
            time.sleep(0.1)
        return False

    def result(self):
        out, err = self.proc.communicate(timeout=60)
        return outcome(out, err, self.proc.returncode)


def race(first_user, first_stmt, second_user, second_stmt, label):
    app = f'gci153-{RUN}-{uuid.uuid4().hex[:6]}'
    holder = Holder(first_user, first_stmt, app + '-a')
    waiter = Waiter(second_user, second_stmt, app + '-b')
    assert waiter.waits(), f'{label}: the second session did not wait behind the first'
    one = holder.commit()
    two = waiter.result()
    for r in (one, two):
        assert r.get('code') != '40P01', f'{label}: deadlock {r}'
    return one, two


def setup_case(role='parent'):
    """A director-issued waiting invitation, with the invitee's confirmed sign-in account (profile pending)."""
    address = f'gci153-race-{RUN}-{uuid.uuid4().hex[:6]}@example.test'
    user = str(uuid.uuid4())
    created_addresses.append(address)
    created_users.append(user)
    sql(f"""begin;
insert into public.pending_roles(email, role, invited_by, expires_at) values ({q(address)}, {q(role)}, {q(DIRECTOR)}, now() + interval '7 days');
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
  values ({q(user)}, {q(address)}, 'authenticated', 'authenticated', now(), now(), now());
commit;""")
    line = value(f"select id from public.pending_roles where email = {q(address)}")
    return address, user, line


def account_role(user):
    return value(f"select coalesce((select role from public.profiles where id = {q(user)}), '<no profile>') || '|' || "
                 f"(select count(*) from auth.users where id = {q(user)})")


def has_line(address):
    return value(f"select count(*) from public.pending_roles where lower(email) = lower({q(address)})") == '1'


def cancel(line):
    return f"select public.cancel_invitation({q(line)})"


ACCEPT = 'select public.apply_pending_role()'

try:
    sql(f"""begin;
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at) values
  ({q(DIRECTOR)}, 'gci153-race-director-{RUN}@example.test', 'authenticated', 'authenticated', now(), now(), now()),
  ({q(DIRECTOR2)}, 'gci153-race-director2-{RUN}@example.test', 'authenticated', 'authenticated', now(), now(), now());
update public.profiles set role = 'director' where id in ({q(DIRECTOR)}, {q(DIRECTOR2)});
commit;""")

    # 1. Cancellation against acceptance.
    address, user, line = setup_case()
    one, two = race(DIRECTOR, cancel(line), user, ACCEPT, '1a cancel first')
    assert '"accountRemoved": true' in one['ok'], one
    assert 'ok' in two and two['ok'] == '', f'1a: the acceptance gives nothing: {two}'
    assert account_role(user) == '<no profile>|0' and not has_line(address), '1a: line and account gone, no role'
    print('PASS 1a cancellation first, acceptance second: the acceptance gives no role; line and account gone')

    address, user, line = setup_case()
    one, two = race(user, ACCEPT, DIRECTOR, cancel(line), '1b accept first')
    assert one['ok'] == 'parent', one
    assert two.get('code') == 'PT409' and two.get('hint') == 'portal.invitation_gone', f'1b: {two}'
    assert account_role(user) == 'parent|1' and not has_line(address), '1b: the account keeps its new role'
    print('PASS 1b acceptance first, cancellation second: portal.invitation_gone; the account keeps its new role')

    # 2. Cancellation against a new invitation of the same address.
    address, user, line = setup_case()
    one, two = race(DIRECTOR, cancel(line), DIRECTOR2, f"select public.prepare_role_invitation({q(address)}, 'admin')", '2a cancel first')
    assert '"accountRemoved": true' in one['ok'] and 'ok' in two and '"needsDelivery": true' in two['ok'], (one, two)
    assert account_role(user) == '<no profile>|0', '2a: the old account is gone'
    assert value(f"select role || '|' || coalesce(target_user_id::text, 'none') || '|' || (id = {q(line)})::text from public.pending_roles where email = {q(address)}") == 'admin|none|false', \
        '2a: a new line, naming no account'
    print('PASS 2a cancellation first, new invitation second: the old account is gone; a new line for the address')

    address, user, line = setup_case()
    one, two = race(DIRECTOR2, f"select public.prepare_role_invitation({q(address)}, 'admin')", DIRECTOR, cancel(line), '2b invite first')
    assert 'ok' in one and 'ok' in two and '"role": "admin"' in two['ok'] and '"accountRemoved": true' in two['ok'], (one, two)
    assert account_role(user) == '<no profile>|0' and not has_line(address), '2b: the cancellation cancels the line as it now is'
    print('PASS 2b new invitation first, cancellation second: the line is judged as it now is (admin) and cancelled')

    # 3. Cancellation against a role change of the same account.
    address, user, line = setup_case()
    one, two = race(DIRECTOR, cancel(line), DIRECTOR2, f"select public.change_user_role({q(user)}, 'parent')", '3a cancel first')
    assert '"accountRemoved": true' in one['ok'], one
    assert 'error' in two or two.get('ok', '') == '', f'3a: the role change finds no account: {two}'
    assert account_role(user) == '<no profile>|0', '3a: the role-less account is gone; no role given'
    print(f"PASS 3a cancellation first, role change second: the account is gone, the change is refused ({two.get('code') or 'no row'})")

    address, user, line = setup_case()
    one, two = race(DIRECTOR2, f"select public.change_user_role({q(user)}, 'parent')", DIRECTOR, cancel(line), '3b change first')
    assert '"role": "parent"' in one['ok'], one
    assert two.get('code') == 'PT409' and two.get('hint') == 'portal.invitation_gone', f'3b: {two}'
    assert account_role(user) == 'parent|1', 'STOP 4 — 3b: the account that now holds a role is untouched'
    print('PASS 3b role change first, cancellation second: portal.invitation_gone; the account keeps its role (stop condition 4)')

    # 3c. A role change first, the line still there (re-queued at the account's address): the cancellation deletes
    # the line and leaves the account with its role.
    address, user, line = setup_case()
    one, two = race(DIRECTOR2, f"select public.change_user_role({q(user)}, 'parent'); reset role; insert into public.pending_roles(id, email, role, invited_by, expires_at) "
                    f"values ({q(line)}, {q(address)}, 'parent', {q(DIRECTOR)}, now() + interval '7 days')", DIRECTOR, cancel(line), '3c change first, line kept')
    assert 'ok' in two and '"accountRemoved": false' in two['ok'], f'3c: {two}'
    assert account_role(user) == 'parent|1' and not has_line(address), 'STOP 4 — 3c: line deleted, account with a role untouched'
    print('PASS 3c role change first with the line kept: the line is deleted, the account keeps its role (stop condition 4)')

    # 4. Two cancellations of the same line.
    address, user, line = setup_case()
    one, two = race(DIRECTOR, cancel(line), DIRECTOR2, cancel(line), '4 two cancellations')
    assert '"accountRemoved": true' in one['ok'] and two.get('hint') == 'portal.invitation_gone', (one, two)
    print('PASS 4 two cancellations of the same line: one cancels, the other gets portal.invitation_gone')
    address, user, line = setup_case()
    one, two = race(DIRECTOR2, cancel(line), DIRECTOR, cancel(line), '4 two cancellations, other order')
    assert '"accountRemoved": true' in one['ok'] and two.get('hint') == 'portal.invitation_gone', (one, two)
    print('PASS 4 two cancellations, other order: the same')
    print('PASS cancel invitation concurrency: every pair, both orders, no deadlock')
finally:
    addresses = ','.join(q(a) for a in created_addresses) or "''"
    users = ','.join(q(u) for u in created_users)
    sql(f"""begin;
delete from public.pending_roles where lower(email) in ({addresses});
delete from public.activity_log where actor_id in ({users}) or target_id in ({users});
-- The synthetic directors may be the database's only ones: removed under the local teardown guard.
alter table public.profiles disable trigger role_security_guard;
delete from auth.users where id in ({users});
update role_security.director_guard set director_count=(select count(*) from public.profiles where role='director');
alter table public.profiles enable trigger role_security_guard;
commit;""", False)
    print('Synthetic fixtures removed.')
