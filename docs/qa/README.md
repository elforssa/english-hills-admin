# QA handover — English Hills platform

For the permanent QA agent taking over testing of this repository. Written on 2027-01-01 from main at `6e69cdb` (latest migration 151), by reading the code, the tests, the CI workflow and the project documents. Nothing here replaces those documents; where they differ from this folder, they win, and the difference is worth reporting.

## Start here

**Read [page 9](09-isolation-and-external-services.md) before running any command.** Its short form:

- Local database tests are isolated from Production by design: fixed loopback addresses and a guard that refuses any other target.
- Three things are **not** isolated on the owner's machine unless you set them: real **e-mail** can be sent, test errors reach the real **monitoring** project, and the Supabase CLI in the main checkout is **linked** to the hosted project.
- Meta is never called by a local test. WhatsApp is only a link; nothing is sent automatically.
- Work in your own clone, on your own stack, with invented data, with e-mail and monitoring off.

## Pages

| # | Page | Answers |
| --- | --- | --- |
| 1 | [Platform overview and architecture](01-platform-overview.md) | What is this, how is it built, which environments exist? |
| 2 | [Feature inventory](02-feature-inventory.md) | Every screen, portal and server route. |
| 3 | [Roles and permissions](03-roles-and-permissions.md) | Who may do what, and where it is enforced. |
| 4 | [Business rules](04-business-rules.md) | The CRM, enrollment, payment, group and attendance rules. |
| 5 | [Automated tests](05-automated-tests.md) | What exists, what each needs, how to run it. |
| 6 | [Known issues and fixed issues](06-known-issues.md) | Open limits, flaky tests, regression candidates. |
| 7 | [Local environment](07-local-environment.md) | A private stack, the app's configuration, test accounts. |
| 8 | [End-to-end scenarios](08-e2e-scenarios.md) | What to test, in priority order. |
| 9 | [Isolation and external services](09-isolation-and-external-services.md) | Can a test reach Production? The rules. |

## What was and was not done for this handover

- **Done:** inspection of the code, the 335 test scripts, the CI workflow, the local configuration (names and hosts only) and the project documents.
- **Not done:** no test was run, no local stack was started, no application code or setting was changed, and nothing was read from or written to Production. The private-stack steps on page 7 come from earlier sessions and were not re-run.

## What this folder never contains

No password, key, token or project reference; no real student, parent, teacher or payment. Examples use invented values. Keep it that way in every update: the CI « docs » job scans Markdown for secrets and personal data.

## The QA agent's limits

- Report findings; do not change application code, migrations or Production settings.
- Never touch Production, by any route: CLI, dashboard, connector or script.
- Never stop, reset or reuse another session's stack or process.
- Ask the owner before: a real-Zoom run, a full local replay of the CI database shards, or anything that would send a message to a person.

## Keeping this folder current

The platform changes weekly. After each release, check the release state on page 6, the feature list on page 2 and the rules on page 4 against [CURRENT_STATE](../ai/CURRENT_STATE.md) and [PRODUCT_RULES](../ai/PRODUCT_RULES.md). Change this folder by pull request, like any other document.
