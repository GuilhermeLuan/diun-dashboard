# Diun Dashboard verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 5629980 (HEAD f3f27f3 changes only specs docs)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/unit/seed.test.ts` `C1 seeds exactly one admin and is idempotent` | yes |
| C2 | `tests/unit/seed.test.ts` `C2 refuses to start without admin variables` | yes - spawns `src/server/boot.ts`, asserts the exit code and the message |
| C3 | `e2e/auth.spec.ts` `C3 sign-up is refused with 403` | yes |
| C4 | `e2e/auth.spec.ts` `C4 pages redirect to login without a session` | yes - the capture match is left to screens.md |
| C5 | `e2e/auth.spec.ts` `C5 signs in and lands on the dashboard` | yes |
| C6 | `e2e/auth.spec.ts` `C6 wrong password shows the error and keeps the email` | yes |
| C7 | `e2e/auth.spec.ts` `C7 update routes answer 401 without a session` | partly - asserts `error`, not the fixed `message` "Faça login para continuar." |
| C8 | `tests/unit/inventory.test.ts` `C8 inventory replaces container rows` | yes |
| C9 | `tests/unit/versions.test.ts` `C9 resolves version in order` | partly - the bentopdf case passes `labelsIgnored: true` by hand; the `IGNORED_LABELS` lookup in `inventory.ts` that sets it has no test |
| C10 | `tests/unit/versions.test.ts` `C10 classifies tag kind` | yes |
| C11 | `tests/unit/versions.test.ts` `C11 sanitises notes repo` | yes on the plan's three examples - an owner with `.` is rejected, though the plan allows `.` (see Findings) |
| C12 | `tests/unit/versions.test.ts` `C12 decides updatability` | yes |
| C13 | `e2e/dashboard.spec.ts` `C13 non-updatable containers are listed under só aviso without a button` | yes |
| C14 | `tests/unit/candidates.test.ts` `C14 formats the header line` | yes - the e2e line only matches `\d+` for `<x>`, but the unit test fixes 3 with the São Paulo boundary |
| C15 | `e2e/dashboard.spec.ts` `C15 empty state reads tudo em dia` | yes |
| C16 | `e2e/dashboard.spec.ts` `C16 phone width stacks rows without horizontal scroll` | yes |
| C17 | `tests/unit/diun.test.ts` `C17 stores a notice with the right secret` | yes |
| C18 | `tests/unit/diun.test.ts` `C18 rejects a wrong or missing secret` | yes |
| C19 | `tests/unit/diun.test.ts` `C19 ignores a repeated notice` | yes |
| C20 | `tests/unit/candidates.test.ts` `C20 matches notices to containers by repo` | partly - the nginx example's "stored with `container_name` null" is never asserted; the test runs `candidateFor`, not `ingestNotice` |
| C21 | `tests/unit/candidates.test.ts` `C21 floating candidate from a new digest` | yes against the plan, but the plan contradicts the capture (see Findings) |
| C22 | `tests/unit/candidates.test.ts` `C22 fixed candidate is the highest newer semver` | partly - "mark older candidates `superseded_by` it" lives in `ingestNotice`, and the test sets `supersededBy: 99` by hand, so nothing checks the marking |
| C23 | `tests/unit/candidates.test.ts` `C23 orders pending by days behind` | no - the code breaks ties by title, not container name. The test's tie (bazarr/radarr) sorts the same either way |
| C24 | `tests/unit/candidates.test.ts` `C24 computes the counters` | yes |
| C25 | `tests/unit/candidates.test.ts` `C25 drops the candidate once installed` | yes |
| C26 | `e2e/dashboard.spec.ts` `C26 safe update queues and shows atualizando` | yes |
| C27 | `tests/unit/updates.test.ts` `C27 refuses a non-updatable container` | yes |
| C28 | `tests/unit/updates.test.ts` `C28 refuses a second request for the same unit` | yes |
| C29 | `tests/unit/updates.test.ts` `C29 enforces the daily limit in sao paulo time` | yes - checks the 10/11 boundary, a refused row that does not count, the day before and the next day |
| C30 | `tests/unit/executor.test.ts` `C30 claims the oldest queued request once` | yes |
| C31 | `tests/unit/unit.test.ts` `C31 resolves the update unit` | yes on the three examples - the rule "only the container name from the request" is broken by `targetVersion` (see Findings) |
| C32 | `tests/unit/executor.test.ts` `C32 edits only the unit image tags and keeps a copy` | yes - an `image:` with a `${VAR}` tag is mangled (see Findings) |
| C33 | `tests/unit/executor.test.ts` `C33 finishes no_update when nothing is pulled` | yes |
| C34 | `tests/unit/unit.test.ts` `C34 selects backup mounts inside the project` + `C34 names the archive and keeps two` | yes |
| C35 | `tests/unit/executor.test.ts` `C35 finishes backup_failed and restores` | partly - the fake host throws a ready-made "over the limit" error; the 2048 MB comparison in `docker.ts` `backup()` has no test |
| C36 | `tests/unit/executor.test.ts` `C36 finishes updated when healthy` | yes - plus `C36 waits for 20 s of stable health within 180 s` |
| C37 | `tests/unit/executor.test.ts` `C37 rolls back an unhealthy unit` | yes - covers both outcomes and the 165 s stability boundary |
| C38 | `tests/unit/executor.test.ts` `C38 marks interrupted requests failed` | yes |
| C39 | `e2e/dashboard.spec.ts` `C39 finished requests update the row` | no - it flips `done` and the new digest in the same instant, which hides the runner's order (`done` before re-inventory); the `rolled_back` backup-file detail is not asserted |
| C40 | `e2e/dashboard.spec.ts` `C40 tentar de novo queues again` | partly - covers only a `safe` row; "with the confirmation of criterion 44 when the verdict is not safe" is untested |
| C41 | `tests/unit/analysis.test.ts` `C41 maps outcomes to history labels` + `e2e/history.spec.ts` `C41 history lists newest requests first` | partly - the 100-row limit is never exercised (5 fixture rows) |
| C42 | `tests/unit/analysis.test.ts` `C42 selects the release range` + `tests/unit/analyzer.test.ts` `C42 analyses a range only once` | yes |
| C43 | `tests/unit/analysis.test.ts` `C43 rejects an unverified excerpt` + `tests/unit/analyzer.test.ts` `C43 rejects an unverified excerpt` | yes |
| C44 | `e2e/dashboard.spec.ts` `C44 breaking dialog requires the acknowledgement` | yes |
| C45 | `e2e/dashboard.spec.ts` `C45 unknown verdict opens the dialog with the reason` | partly - covers only `unknown`; the "not yet analysed" case (`Analisando…`) is untested |
| C46 | `tests/unit/analysis.test.ts` `C46 maps unknown reasons to sentences` + `tests/unit/analyzer.test.ts` `C46 skips the model without a range or notes repo` | yes |
| C47 | `tests/unit/analyzer.test.ts` `C47 stores fetch_failed and retries` | partly - only GitHub fails; a DeepSeek failure or timeout is never simulated, and "retry on the next inventory run" is not what `main.ts` does |
| C48 | `tests/unit/updates.test.ts` `C48 a breaking verdict does not refuse` | yes, weakly - no `breaking` analysis row exists in the test, but `requestUpdate` never reads a verdict |
| C49 | `tests/unit/updates.test.ts` `C49 stores the confirmed analysis id` | no - it passes `analysisId: 7` straight into `requestUpdate`. The route code that picks the shown analysis (`row?.analysis?.id` in `api/updates/route.ts`) has no test, and C44's e2e does not assert `analysis_id` |
| C50 | `tests/unit/deploy.test.ts` `C50 compose keeps the socket out of web` | yes |
| C51 | `tests/unit/deploy.test.ts` `C51 ships the diun configuration` | partly - "keeping the Telegram notifier" is checked as `notif.telegram` defined; the shipped block has no token or chatIDs |
| C52 | `tests/unit/deploy.test.ts` `C52 readme lists the cutover in order` | yes |
| C53 | `tests/unit/candidates.test.ts` `C53 summary matches the counters` + `e2e/summary.spec.ts` `C53 summary answers with the token` | yes - the e2e asserts the plan's exact 8/7/1/22/gluetun/1 body |
| C54 | `e2e/summary.spec.ts` `C54 summary refuses without token` | partly - asserts `error`, not the fixed `message` |
| C55 | `tests/unit/summary.test.ts` `C55 empty summary token never matches` | yes |
| C56 | `e2e/summary.spec.ts` `C56 summary token cannot request updates` | yes |
| C57 | `tests/unit/deploy.test.ts` `C57 readme carries the homepage widget` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| After a finished update the row comes back with "Atualizar" instead of leaving "Pendentes" (AC 39, AC 25) | `executor.ts` `finish()` sets `done` first. `main.ts` then runs `refresh()`, and that inventory waits on docker inspect, probes and ghcr calls. The page's 3 s poll sees `done`, stops polling and runs `router.refresh()` while the `container` row still has the old digest or version, so `candidateFor` still returns the candidate. The row stays, not busy and not flagged for attention, until a manual reload. C39's e2e writes `done` and the new digest at the same moment, so it cannot catch this | re-inventory the unit before writing `done` (or keep polling until the candidate is gone), and make C39 set `done` before the digest changes || 3ae05d7 - `processRequest` runs the inventory refresh before writing `done`; C36 `run-time choices` asserts the refresh sees `running`, C39 writes digest then `done` |
| Ties in "Pendentes" are broken by title, not by container name (AC 23) | `candidates.ts:96` uses `a.title.localeCompare(b.title)`. Throwaway example: `zeta` (notesRepo `x/alpha`, title "Alpha") and `beta`, both 3 days behind, come out as `["zeta","beta"]`; the plan's rule gives `["beta","zeta"]` | break ties on `primary.name`, and add a tie case where title order and name order differ || 3ae05d7 - ties on `primary.name`; C23 adds the zeta/beta case |
| AC 21 contradicts the binding `dashboard.png` | The plan says a floating candidate shows as `<installed version> → <tag>` (e.g. `4.0.15 → latest`). The capture shows resolved versions on floating rows: Sonarr `4.0.15 → 4.0.16`, Traefik `3.6.1 → 3.6.2`, Radarr, Uptime Kuma `2.0.1 → 2.0.2`, Streamystats, qBittorrent. Only Gluetun shows `→ latest`. `## Differences from the source` says "None" | the user decides: either list this under `## Differences from the source` with `Confirmed: y`, or show the newest release's tag on floating rows || 3ae05d7 - user chose the version (AD-006); AC 21 reworded, C21 asserts `4.0.15 → 4.0.16`, `v`-style and the `latest` fallback |
| `analysis_id` from the dialog is not covered at the layer where it is chosen (AC 49) | C49 calls `requestUpdate(..., { analysisId: 7 })` directly. `api/updates/route.ts:14` picks `row?.analysis?.id`, and no test sees that value; C44's e2e reads the queued row but asserts only `targetVersion` | in C44's e2e, assert `queued.analysisId` equals the Immich analysis id || 3ae05d7 - C44 e2e asserts `queued.analysisId` is the Immich analysis id |
| `fetch_failed` is retried every 5 s, not on the next inventory run (AC 47) | `main.ts:37` calls `analyzePending` on every idle 5 s tick, and `analyzer.ts:44` retries any `fetch_failed` row. During a GitHub or DeepSeek outage that is about 720 calls an hour per range, which uses up GitHub's 60/h unauthenticated limit | retry `fetch_failed` only in `refresh()`, or skip rows whose `analysedAt` is newer than the last inventory || 3ae05d7 - `retryFailed` only from `refresh()`; C47 asserts the idle tick makes no call |
| A fixed-tag compose `image:` that uses a variable is corrupted (door 3 says only the tag changes) | Throwaway example: `editComposeTags("…immich-server:${IMMICH_VERSION:-release}", …, "v3.5.0")` returns `immich-server:${IMMICH_VERSION:v3.5.0`, because `lastIndexOf(":")` lands inside `${…}`. Immich's stock compose is written this way. `compose pull` then fails and the file is restored, so every such update ends `failed` | leave a tag that contains `${` alone (finish `failed` with a clear detail, or edit the `.env` value), and add the case to C32 || 3ae05d7 - `editComposeTags` refuses `${…}` tags, request ends `failed` with the file untouched; C32 cases in unit and executor tests |
| The runner takes the target version from the request row (AC 31: "only the container name from the request") | `executor.ts:81-82` uses `req.targetVersion`, which the web wrote when the user clicked. If a newer tag arrives between queueing and running, the runner installs the stale one | compute the candidate at execution time from `container` + `update_event`, or record this as an approved difference || 3ae05d7 - target computed at run time from `update_event`; C32 asserts a later `v3.6.0` wins |
| The 2048 MB backup limit has no test (AC 35) | `docker.ts:71` `if (size > limitMb)` is reached only through the real docker host; C35's fake throws a fixed message, so an inverted or off-by-one comparison stays green | take the size check out of `backup()` into a pure function, then test 2048 (passes) and 2049 (fails) || 3ae05d7 - `backupSizeError` pure function; C35 tests 2048 and 2049 |
| Superseding older fixed-tag notices has no test (AC 22) | `diun.ts:32-41` marks `superseded_by`. C22 hand-sets `supersededBy: 99` on its event. A throwaway run confirms the marking works today, but nothing guards it | in C22, ingest `v3.4.3` and then `v3.5.0` through `ingestNotice` and assert the first row's `supersededBy` || 3ae05d7 - C22 ingests `v3.4.3` then `v3.5.0` through `ingestNotice` |
| Shipped Diun config drops Telegram credentials (AC 51) | `deploy/diun/diun.yml` `notif.telegram` holds only `templateBody` (no `token` or `chatIDs`), and README step 3 says to "copy `deploy/diun/diun.yml` over `~/diun/diun.yml`". The C51 test only checks `notif.telegram` is defined | keep `token`/`chatIDs` placeholders (or `tokenFile`) in the shipped block, or tell the README to merge rather than overwrite; assert them in C51 || 3ae05d7 - credentials stay in the diun container env (as on init01); README step 3 says to keep them; C51 asserts it |
| Several checks prove only part of their criterion | C40 has no non-`safe` retry; C45 has no `Analisando…` case; C41 never exercises the 100-row limit; C47 has no DeepSeek failure or timeout; C20 does not assert `container_name` null for nginx; C7 and C54 do not assert the `message`; C39 does not assert the backup file name in the detail; C9's bentopdf case skips the `IGNORED_LABELS` lookup | add the missing case to each named test || 3ae05d7 - C40 non-safe retry, C45 `Analisando…`, C41 100-row limit, C47 DeepSeek failure/timeout, C20 nginx null, C7/C54 `message`, C39 backup name, C9 bentopdf through the inventory |
| `notes_repo` rejects an owner containing `.` (AC 11 allows `.`) | `versions.ts:62` owner class is `[A-Za-z0-9][A-Za-z0-9_-]*`. Throwaway: `safeNotesRepo("https://github.com/my.org/repo")` gives `null`. GitHub owners cannot contain `.`, so this does no harm in practice | either allow `.` in the owner as the plan says, or change the plan's wording || 3ae05d7 - owner accepts `.`; C11 asserts `my.org/repo` |
