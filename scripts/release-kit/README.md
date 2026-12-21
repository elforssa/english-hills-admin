# Release-kit restore tooling (reviewed copy)

These files restore a full manual dump of Production into a private, **empty** local Supabase database and bring that copy level with Production, as the [backup and restore proof](../../docs/ai/WORKFLOWS.md#production-backup-and-restore-proof) requires. They are the tooling proved on the private kit of 2026-11-30 (Release B of UFR-r1), copied into the repository by plan TPF-r1 (requirement T-N4 of its [approval record](../../docs/architecture/plans/teacher-pay-fields-removal.md#requirements-bound-by-the-review)) so that every later kit starts from a reviewed copy instead of the previous kit.

**Never put data here.** The dump files (`roles.sql`, `schema.sql`, `data.sql`), the ledger export (`ledger.json`), the privilege snapshot (`privileges_before.json`), every count, export, log and intermediate file stay in the private kit folder outside the repository. Only these scripts are in the repository.

## Files

| File | What it does |
| --- | --- |
| `restore_all.sh` | The whole restore: `restore.sql`, then `restore_post.sql`, then the ledger from `ledger.json`, then the privilege alignment and its comparison. Usage: `restore_all.sh <port> <workdir>`, run from the kit folder that holds the dump |
| `restore.sql` | Roles, schema and data in one transaction; holds Production's `NOT VALID` checks off during the data load and re-adds them `NOT VALID` |
| `restore_post.sql` | The application triggers and policy on platform tables that the CLI schema dump does not carry (`on_auth_user_created`, three `receptionist_no_truncate`, and the `storage.objects` policy « reserved asset insert » of migration 046); safe to run twice |
| `gen_privilege_alignment.py` | Writes the SQL that makes the copy's table, sequence, column, function and default privileges equal the Production snapshot |
| `cmp_privileges.py` | Compares the Production snapshot with the copy's; the proof expects every count of differences to be 0 |
| `q_privileges.sql` | Read-only privilege snapshot (Production before the dump, the copy after the restore) |
| `q_ledger.sql` | Read-only export of the migration ledger (not in the dump) |
| `q_counts.sql` | Read-only per-table row counts, compared between Production and the copy |
| `q_nonpublic_triggers.sql` | Read-only list of the triggers on platform schemas (`auth`, `storage` and others) |
| `q_nonpublic_policies.sql` | Read-only list of the row-security policies on platform schemas (`auth`, `storage` and others), each with an MD5 digest, compared between Production and the copy |
| `q_event_triggers.sql` | Read-only list of event triggers, compared between Production and the copy |

The only connection settings in them are the default user and password of a local Supabase stack on `127.0.0.1` (the port is an argument). They hold no Production credential, identifier, e-mail address, phone number or data value (checked on 2026-11-30 for plan TPF-r1).

Known wording left as proved: the first comment line of `restore.sql` says « pre-143 backup » (it was written for that kit); `restore_post.sql` names the platform triggers read from Production for the kit of 2026-11-30.

## How a new kit obtains and verifies them

1. **Copy from a named commit of `main`**, never from an older kit. For each file: `git show <commit>:scripts/release-kit/<file> > <kit>/<file>`, then make `restore_all.sh` executable. Write the commit SHA in the kit's `README.txt`.
2. **Record the SHA-256 of each copied file** in the kit's `SHA256SUMS`, next to the dump files, the ledger export and the privilege snapshot.
3. **Read the platform triggers and policies again** for that kit with `q_nonpublic_triggers.sql` and `q_nonpublic_policies.sql` (read-only, on Production, under the backup approval) and compare them with the four triggers and the one policy in `restore_post.sql`; after the restore, run `q_nonpublic_policies.sql` on the copy too, and its output must equal Production's. A difference means `restore_post.sql` must change: that change goes through a reviewed pull request first, never by hand in the kit.
4. **Before a restore**, the operator compares the kit's copies with the repository: `shasum -a 256 <kit>/<file>` against `git show <commit>:scripts/release-kit/<file> | shasum -a 256`. Any difference stops the restore.

The files of the kit of 2026-11-30 are byte-identical to these, except `restore_post.sql` (the storage policy was added after that kit) and `q_nonpublic_policies.sql` (new). Their SHA-256 at the latest commit that changed them:

| File | SHA-256 |
| --- | --- |
| `restore_all.sh` | `13f9f48bdffa352b33dc4315983a5bea07f4736c80ada8e8a7e605b55b29b54e` |
| `restore.sql` | `d84cc01af5628d8f66abcd2877626bb49a42b5b9d4a5b9bce3ee90ff7bfcec1e` |
| `restore_post.sql` | `206f5e9ea2ef11148712e6906a80b053d66aeff40e297de6aa4596ff755ee682` |
| `gen_privilege_alignment.py` | `1b8a9063cb519a518cb2d980710ce17b32fc526b7b259ac03bb6b0e97c62a6cd` |
| `cmp_privileges.py` | `8eeb0e087de31b71b21c16b7c74d63cdbb5d7648bc47f044087d024da6a1a923` |
| `q_privileges.sql` | `6880102d0f593660a44ccf9bf6fe5cb8e3b44eb94aa595eb178b2a62e704643e` |
| `q_ledger.sql` | `4fcbcd2e681119a173f954106c07ed263fd7ca984d9dbf0eba52df133c444994` |
| `q_counts.sql` | `8c266375ee463e0336666418178ccd9180f5dcee9f04a332e53c323b33e5eec7` |
| `q_nonpublic_triggers.sql` | `eafcf829bb1d1c683f5ecc0d843eb44e7dd1eb7c5ce66ebd2f8bbcc353a99340` |
| `q_nonpublic_policies.sql` | `a7745c50f0b91d7ee84354f4d8f5edc6b0a9d692c6f2d6df6b5211ad7ea6a774` |
| `q_event_triggers.sql` | `de01007793ddb397a31bccc3b002e495e36a8a5f9ab6dfb071f453a0cbbdbf07` |

A later change to any of these files is a reviewed change of release tooling (Tier 3 consequences); the table above is updated in the same pull request.
