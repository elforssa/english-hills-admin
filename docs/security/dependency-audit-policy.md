# Dependency audit policy

Verify retains two blocking security gates:

- `npm audit --omit=dev --audit-level=moderate`: production dependencies have no exceptions at moderate, high or critical severity.
- `npm run audit:policy`: full dependency audit including dev, optional and peer dependencies. All moderate/high/critical findings block except the exact temporary exception below. Low/info findings are counted but do not block, matching the existing threshold.

## Temporary build/lint exception

[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) affects `braces <=3.0.3`, severity high. On 2026-10-03 the npm registry publishes no patched braces release. This is a temporary exact advisory exception for that upstream issue, not a general vulnerability waiver.

The policy recursively checks npm audit provenance: propagated package findings must lead exclusively to this advisory. It verifies package, high severity, affected range and exact installed node paths. It independently resolves all lockfile dependency, optional and peer edges to braces, including hoisted consumers, and compares the entire incoming graph with the approved tooling graph. Every approved node must be dev-only at its recorded version; manifest and lockfile roots must agree. New runtime or dev consumers, path/version/classification drift, other moderate/high/critical advisories, missing/cyclic provenance and invalid/unavailable metadata fail closed. Application-source literal references to these tooling packages also fail; indirect/computed imports still require human source review.

Compatible npm fix metadata blocks the exception. Every published braces version is validated with the explicitly declared npm semver package; malformed metadata fails closed. Any newer stable release requires reassessment even before advisory metadata catches up. Prereleases alone do not retire the exception. Build metadata does not make a release a prerelease and is ignored for precedence, following normal SemVer semantics. npm's current major Tailwind migration / ESLint-config downgrade suggestions do not count as compatible fixes. Do not adopt those suggestions automatically. A major release or changed path needs a scoped compatibility assessment; remove this exception when a safe remedy becomes available. Errors never print raw audit JSON, registry stderr or credentials.

Approved roots and paths (all dev-only after reclassification):

- `tailwindcss@3.4.19 -> chokidar@3.6.0 -> braces@3.0.3`
- `tailwindcss@3.4.19 -> micromatch@4.0.8 -> braces@3.0.3`
- `tailwindcss@3.4.19 -> fast-glob@3.3.3 -> micromatch@4.0.8 -> braces@3.0.3`
- `eslint-config-next@15.5.24 -> @next/eslint-plugin-next@15.5.24 -> fast-glob@3.3.1 -> micromatch@4.0.8 -> braces@3.0.3`
- `tailwindcss-animate@1.0.7` has a Tailwind peer edge covering the first three paths.

Before this change, tailwindcss-animate was incorrectly a production dependency; its peer edge classified Tailwind and its transitive tooling as production. Its sole code reference is `tailwind.config.js`, where it generates animation CSS during compilation. No browser/server source imports it. The emitted CSS still ships; the plugin itself is build tooling. Tailwind, Next and eslint-config-next versions are unchanged.

DOMPurify is a production optional dependency of `jspdf@4.2.1` with range `^3.3.1`. The lockfile updates `3.4.15 -> 3.4.16`, resolving [GHSA-p98j-92pf-mc4p](https://github.com/advisories/GHSA-p98j-92pf-mc4p) without a direct jsPDF upgrade or override. This lockfile-only step was later superseded by the exact override described in [DOMPurify override under jsPDF](#dompurify-override-under-jspdf).

Run `npm run test:audit-policy` for synthetic positive/negative policy regressions, then both live gates. These are source/CI policy changes only; they do not authorize merge, deployment or Production operations. Architecture, product invariants, permissions and CRM/H3 behavior are unchanged.

## Retired dev-only minimatch exception

[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) (`minimatch`, moderate) had a temporary exact exception for dev-only copies, owner-approved on 2026-11-03 ([OWNER_DECISIONS](../ai/OWNER_DECISIONS.md#dependency-audit--minimatch-dev-only-exception--approved-2026-11-03)) and narrowed on 2026-11-05 to the one copy `minimatch@10.2.5` under `@typescript-eslint/typescript-estree@8.59.3`.

It was retired on 2026-12-02 with owner approval ([OWNER_DECISIONS](../ai/OWNER_DECISIONS.md#dependency-audit--minimatch-exception-retired-and-sentry-glob-pin-raised--approved-2026-12-02)). Three new minimatch advisories (GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75, affecting 7.4.0–11.0.7) and a critical dev-only `cross-spawn` advisory (GHSA-ghv9-86vm-4v8m, 7.0.0–7.0.6) made the gate fail on `main`. The non-force `npm audit fix` moved `@typescript-eslint/*` 8.59.3 → 8.74.0 (dev-only, inside eslint-config-next's existing range). That typescript-estree requires `minimatch ^11.0.1`, installed at 11.0.10, so no affected copy remains. The same fix moved `cross-spawn` 7.0.6 → 7.1.2. The gate now accepts only the braces exception: any moderate, high or critical minimatch finding fails like every other unapproved advisory.

The production minimatch is the one under the Sentry bundler plugins. It comes from the `"@sentry/bundler-plugins": { "glob": "15.0.20" }` override (raised from 14.0.3, which GHSA-qxr8-q827-836c affects, to 14.0.7, and on 2026-12-30 to 15.0.20; see [glob 15 override](#glob-15-override-2026-12-30)) and was 11.0.10 until 2026-12-30, now 11.0.31 (see [minimatch lockfile refresh](#minimatch-lockfile-refresh-2026-12-30)). The production gate covers it with no exception.

## Compatible selector-parser remediation

The dependency-security correction retains Tailwind CSS 3.4.19 and postcss-nested 6.2.0, and pins `postcss-selector-parser` through an exact npm override, first to `7.1.6` for [GHSA-rj75-hqrm-r3gf](https://github.com/advisories/GHSA-rj75-hqrm-r3gf) and since 2026-12-22 to `7.1.8` (see [selector-parser override raised to 7.1.8](#selector-parser-override-raised-to-718-2026-12-22)). Both consumers request 6.x; registry investigation in October 2026 (the first override) found no fixed 6.x parser or compatible same-major parent release moving both paths to a patched parser. This is a compatibility override, not an audit exception. The existing `source-map-js` lockfile correction to 1.2.2 also remains in place.

Tailwind uses synchronous parsing, AST factories/traversal/mutation, serialization and `dist/util/unesc`; postcss-nested uses synchronous parsing, nesting replacement, cloning and combinator/prepend serialization. The v7 insertion-during-iteration change and later bounded-depth/serialization fixes require consumer validation. `npm run test:css-toolchain`, included in full app tests, executes both actual consumers and covers application CSS, responsive/dark/group/peer/arbitrary variants, prefix/important modes, `@apply`, nesting and bubbled at-rules. Local differential compilation compared application and UI Foundation CSS plus selector fixtures against parser 6.1.4; browser validation remains separate evidence.

Reassess this exact override when compatible parent releases adopt a fixed parser. Keep both live audit gates and the existing braces policy unchanged; installation alone is not compatibility evidence. This source change remains subject to exact-SHA independent review and owner merge/release approval.

## DOMPurify override under jsPDF

On 2026-12-03 GitHub published [GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) (moderate, `dompurify <3.4.18`) and [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) (high, `dompurify <3.5.0`). The production gate failed on every branch because the lockfile held `dompurify@3.4.17`, a production optional dependency of `jspdf@4.2.1` (range `^3.3.1`). jsPDF 4.2.1 is the latest release, so no jsPDF patch or minor moves the dependency. The override `"jspdf": { "dompurify": "3.5.0" }` pins the first version that fixes both advisories; it is inside jsPDF's own range, so it is an exact pin, not a compatibility stretch. Remove it when a jsPDF release requires `dompurify >=3.5.0`.

jsPDF loads DOMPurify only inside `doc.html()`. The application's only jsPDF use is `src/lib/receiptPdf.js` (receipts page, receipt print page, parent and student portals), which draws text and images and never calls `doc.html()`. Receipt checks: `test-receipt-client-regressions`, `test-receipt-phone` (both in `npm test`) and `render-synthetic-receipt-pdf`.

The Zoom Video SDK UI toolkit bundles its own DOMPurify copy (3.4.13) inside its minified dist. npm audit cannot see a bundled copy; it is outside this gate and unchanged here (the toolkit version is pinned for separate reasons).

## rimraf override under flat-cache (dev only)

On 2026-12-04 GitHub published [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) (moderate, `glob <=14.0.5`, first fix 14.0.6). The only affected copy was dev-only: `eslint@8.57.1 -> file-entry-cache@6.0.1 -> flat-cache@3.2.0 -> rimraf@3.0.2 -> glob@7.2.3`, which failed the full gate. No ESLint 8 line, file-entry-cache 6 or flat-cache 3 release moves off rimraf 3; npm's only suggestion is ESLint 10 (a major, its own decision). The override `"flat-cache": { "rimraf": "6.1.4" }` replaces rimraf 3 with the current release, which depends on `glob ^14.0.3` and dedupes to the existing `glob@14.0.7`. flat-cache's single use is `require('rimraf').sync(file, { glob: false })` in `src/del.js`; rimraf 6 keeps the CommonJS `sync` export and that options shape, and the call never globbed. rimraf 6 needs Node 20 or 22+; CI and local use Node 22. The override also drops the dev-only glob 7 helpers (`fs.realpath`, `inflight`, `inherits`, `once`, `path-is-absolute`, `wrappy`) from the lockfile and adds `package-json-from-dist@1.0.1`.

Validation: flat-cache save, load, `removeCacheFile` and `destroy` against a temporary directory; `npm run lint` twice so the second run reads and rewrites the ESLint cache. Remove the override when the ESLint toolchain no longer installs rimraf 3 (ESLint 9+). Neither override is an audit exception: both gates run with no new exception, and the braces exception is unchanged. On 2026-12-30 the override moved to `6.1.7`, which requests `glob ^15.0.19` (see [glob 15 override](#glob-15-override-2026-12-30)).

## semver lockfile refresh (2026-12-16)

On 2026-12-16 GitHub published [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) (moderate, ReDoS in node-semver range parsing; `<5.7.3`, `>=6.0.0 <6.3.2`, `>=7.0.0 <7.8.6`). The production gate failed on `node_modules/semver` (7.8.5) and the 6.3.1 copies under `@babel/core` and `@babel/helper-compilation-targets`. Every declared range already admits a fix, so this is a lockfile-only refresh, not an override and not an exception: `semver` 7.8.5 -> 7.8.6 and every nested 6.3.1 copy -> 6.3.2 (also the dev-only copies under `eslint-plugin-import`, `eslint-plugin-react` and `node-exports-info`). `npm update semver` would not move the `@babel/core` copy, so its lock entry was removed and re-resolved with `npm install --package-lock-only`; no other package changed.

## selector-parser override raised to 7.1.8 (2026-12-22)

[GHSA-67xj-gfww-g738](https://github.com/advisories/GHSA-67xj-gfww-g738) (moderate, quadratic-time selector parsing; `>=4.0.0-rc.0 <6.1.6`, `>=7.0.0 <7.1.8`) failed the full gate on the dev-only `postcss-selector-parser@7.1.6` used by `tailwindcss@3.4.19` and `postcss-nested@6.2.0`; the production gate was unaffected. The exact override moves from `7.1.6` to `7.1.8`, the first patched 7.x release (not 7.2.x). 7.1.8 replaces its `cssesc` dependency with an internal copy, so the now-unused dev-only `cssesc@3.0.0` leaves the lockfile; no other package changed. `scripts/test-css-toolchain.mjs` asserts the new pinned version. This is not an exception: both gates pass with no new exception.

Validation: `npm run test:css-toolchain` with `CSS_BASELINE_COMPARE` against a baseline written under 7.1.6 is byte-identical (application, UI Foundation, variant, prefix/important and nested fixtures), and the CSS files `next build` emits are identical before and after. Parser 6.1.6 now also fixes this advisory for the 6.x line both consumers request; whether to drop the override in favour of 6.x is a separate decision.

## minimatch lockfile refresh (2026-12-30)

On 2026-12-30 at 00:40Z GitHub published [GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr) (moderate, superlinear compile-time CPU use in minimatch; `>=11.0.0 <11.0.25`, first fix 11.0.25). Both 11.x copies were 11.0.10, so `npm audit` failed in the `app` job on every branch: the production copy under `glob@14.0.7` (the Sentry bundler plugins' glob, pinned by the existing override; range `^11.0.5`) and the dev-only copy under `@typescript-eslint/typescript-estree@8.74.0` (range `^11.0.1`). Both ranges already admit a fix, so this is a lockfile-only refresh, not an override and not an exception. Both copies move 11.0.10 -> 11.0.31, the newest 11.x release on 2026-12-30. Its own declared ranges move `@isaacs/nonrecursive-glob-match` 1.1.0 -> 1.1.14 (already in the lockfile) and both nested `brace-expansion` copies 5.1.2 -> 5.1.6. No package is added or removed and no other package changed. The dev-only `minimatch@3.1.5` at the root is outside the range and unchanged. `npm update minimatch` moved only the dev copy, so the two glob-nested entries were removed and re-resolved with `npm install --package-lock-only`.

All three updated packages are published by the maintainers' GitHub Actions release workflows, with SLSA provenance pointing to their own repositories (`isaacs/minimatch`, `isaacs/nonrecursive-glob-match`, `juliangruber/brace-expansion`). Their registry signatures verify. None has an install, preinstall or postinstall script, and none adds a binary.

## glob 15 override (2026-12-30)

On 2026-12-30 between 21:04Z and 21:26Z GitHub published three moderate glob advisories: [GHSA-hp5p-9wvv-f553](https://github.com/advisories/GHSA-hp5p-9wvv-f553) (`>=14.0.6 <14.0.8`), [GHSA-c2rc-mfgr-7g6v](https://github.com/advisories/GHSA-c2rc-mfgr-7g6v) (`>=14.0.0 <14.0.9`) and [GHSA-ph72-6qx5-m2gq](https://github.com/advisories/GHSA-ph72-6qx5-m2gq) (`>=10.4.0 <=15.0.4`, first fix 15.0.5, no 14.x fix). The one copy, `glob@14.0.7`, failed both gates: production through the Sentry bundler plugins and dev-only through `rimraf@6.1.4`. A complete fix needs glob 15.0.5 or later. No `@sentry/bundler-plugins` release requests glob 15 (10.78.3 requests `^13.0.6`; the latest 11.30.0 requests `^14.0.6`), so a Sentry upgrade would not remove the override.

Two exact overrides change; neither is an audit exception:

- `"@sentry/bundler-plugins": { "glob": "15.0.20" }` (was 14.0.7). The plug-in itself requests `^13.0.6`, so this remains a compatibility override.
- `"flat-cache": { "rimraf": "6.1.7" }` (was 6.1.4). rimraf 6.1.7 requests `glob ^15.0.19`, so it shares the same `glob@15.0.20` inside its own range. This was preferred over forcing glob 15 under rimraf 6.1.4, which was built for glob 14.

Lockfile: `glob` 14.0.7 -> 15.0.20 (production), `path-scurry` 3.0.3 -> 4.1.8 (production), `rimraf` 6.1.4 -> 6.1.7 (dev-only). glob 15 drops `minipass` and path-scurry 4 drops its nested `lru-cache` (11.5.4), so both entries leave the lockfile. No package is added and no other entry changed. The nested `minimatch@11.0.31` is unchanged (glob 15.0.20 requests `^11.0.31`).

glob 15 breaking changes and their effect here: Node `20 || >=22` (CI uses Node 22, the README asks for Node 22 or newer; rimraf 6 already needed Node 20 or 22+); stream APIs removed and iterators changed (neither caller uses them: the Sentry plug-in calls only `glob()` with `absolute`, `nodir` and `ignore`, rimraf calls `glob()`/`globSync()` only when its `glob` option is set, and flat-cache passes `glob: false`); a pattern ending in `/**` no longer returns the path before `**` when that path is a link to a file, a broken link or, with `nodir`, a link to a directory (the Sentry patterns are `<dist>/server/**`, `<dist>/serverless/**`, `<dist>/static/chunks/**` and `<dist>/static/**/*.map` under real directories, and `next build` writes no symbolic links). The CommonJS `require('glob')` export used by the plug-in's CommonJS build is kept.

Validation against the same `.next` build (made with source maps and debug IDs on, no token, Sentry telemetry off), running the plug-in's real manager code with the Sentry CLI replaced by a recorder and all outbound network blocked: for the `webpack-nodejs`, `webpack-edge`, `webpack-client` and `after-production-compile-webpack` option sets built by `@sentry/nextjs`, the glob results of the upload assets with their ignore list, the delete-after-upload patterns and `**/*.map`, and the prepared debug-ID upload bundles (289 server and 167 client files, compared by content hash) are identical under glob 14.0.7 and 15.0.20. With a `.map` file seeded next to every static file, `deleteArtifacts` removes the same 177 maps and nothing else under both versions. flat-cache with rimraf 6.1.7 saves, loads, removes and destroys its cache in a temporary directory, deletes only the literal path it is given (a file named `cache*` leaves `cache1` and `cacheX` in place), and still refuses the root. ESLint with `--cache` runs twice and reads the cache on the second run.

All three updated packages are published by isaacs' GitHub Actions release workflows (`.github/workflows/release.yml`) with SLSA provenance pointing to `isaacs/node-glob` v15.0.20, `isaacs/path-scurry` v4.1.8 and `isaacs/rimraf` v6.1.7; rimraf 6.1.4 was published by hand. Their registry signatures verify and the lockfile integrity equals the registry's. None has an install, preinstall or postinstall script; the lockfile's `hasInstallScript` count is unchanged. Remove the Sentry override when a Sentry release requests a fixed glob, and the rimraf override as described above.
