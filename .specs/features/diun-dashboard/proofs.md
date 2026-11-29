# diun-dashboard proofs

**HEAD**: 5629980
**Tree**: clean
**Shell**: /bin/sh
**Result**: 65 pass, 4 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ C1 seeds exactly one admin and is idempotent` | pass |
| C2 | `run unit / ✓ C2 refuses to start without admin variables` | pass |
| C3 | `run e2e / ✓ C3 sign-up is refused with 403` | pass |
| C4 | `run e2e / ✓ C4 pages redirect to login without a session` | pass |
| C4 | `browser - open /login signed out, save captures/login.running.png` | **not judged** (screens.md) |
| C5 | `run e2e / ✓ C5 signs in and lands on the dashboard` | pass |
| C6 | `run e2e / ✓ C6 wrong password shows the error and keeps the email` | pass |
| C7 | `run e2e / ✓ C7 update routes answer 401 without a session` | pass |
| C8 | `run unit / ✓ C8 inventory replaces container rows` | pass |
| C9 | `run unit / ✓ C9 resolves version in order` | pass |
| C10 | `run unit / ✓ C10 classifies tag kind` | pass |
| C11 | `run unit / ✓ C11 sanitises notes repo` | pass |
| C12 | `run unit / ✓ C12 decides updatability` | pass |
| C13 | `run e2e / ✓ C13 non-updatable containers are listed under só aviso without a button` | pass |
| C13 | `browser - sign in with the e2e fixture, open /, save captures/dashboard.running.png` | **not judged** (screens.md) |
| C14 | `run unit / ✓ C14 formats the header line` | pass |
| C14 | `run e2e / ✓ C14 header shows inventory age and updates today` | pass |
| C15 | `run e2e / ✓ C15 empty state reads tudo em dia` | pass |
| C16 | `run e2e / ✓ C16 phone width stacks rows without horizontal scroll` | pass |
| C17 | `run unit / ✓ C17 stores a notice with the right secret` | pass |
| C18 | `run unit / ✓ C18 rejects a wrong or missing secret` | pass |
| C19 | `run unit / ✓ C19 ignores a repeated notice` | pass |
| C20 | `run unit / ✓ C20 matches notices to containers by repo` | pass |
| C21 | `run unit / ✓ C21 floating candidate from a new digest` | pass |
| C22 | `run unit / ✓ C22 fixed candidate is the highest newer semver` | pass |
| C23 | `run unit / ✓ C23 orders pending by days behind` | pass |
| C24 | `run unit / ✓ C24 computes the counters` | pass |
| C25 | `run unit / ✓ C25 drops the candidate once installed` | pass |
| C26 | `run e2e / ✓ C26 safe update queues and shows atualizando` | pass |
| C27 | `run unit / ✓ C27 refuses a non-updatable container` | pass |
| C28 | `run unit / ✓ C28 refuses a second request for the same unit` | pass |
| C29 | `run unit / ✓ C29 enforces the daily limit in sao paulo time` | pass |
| C30 | `run unit / ✓ C30 claims the oldest queued request once` | pass |
| C31 | `run unit / ✓ C31 resolves the update unit` | pass |
| C32 | `run unit / ✓ C32 edits only the unit image tags and keeps a copy` | pass |
| C33 | `run unit / ✓ C33 finishes no_update when nothing is pulled` | pass |
| C34 | `run unit / ✓ C34 selects backup mounts inside the project` | pass |
| C34 | `run unit / ✓ C34 names the archive and keeps two` | pass |
| C35 | `run unit / ✓ C35 finishes backup_failed and restores` | pass |
| C36 | `run unit / ✓ C36 finishes updated when healthy` | pass |
| C37 | `run unit / ✓ C37 rolls back an unhealthy unit` | pass |
| C38 | `run unit / ✓ C38 marks interrupted requests failed` | pass |
| C39 | `run e2e / ✓ C39 finished requests update the row` | pass |
| C40 | `run e2e / ✓ C40 tentar de novo queues again` | pass |
| C41 | `run unit / ✓ C41 maps outcomes to history labels` | pass |
| C41 | `run e2e / ✓ C41 history lists newest requests first` | pass |
| C41 | `browser - open "Histórico" with the e2e fixture, save captures/history.running.png` | **not judged** (screens.md) |
| C42 | `run unit / ✓ C42 selects the release range` | pass |
| C42 | `run unit / ✓ C42 analyses a range only once` | pass |
| C43 | `run unit / ✓ C43 rejects an unverified excerpt` | pass |
| C44 | `run e2e / ✓ C44 breaking dialog requires the acknowledgement` | pass |
| C44 | `browser - open the Immich dialog with the e2e fixture, save captures/confirm-breaking.running.png` | **not judged** (screens.md) |
| C45 | `run e2e / ✓ C45 unknown verdict opens the dialog with the reason` | pass |
| C46 | `run unit / ✓ C46 maps unknown reasons to sentences` | pass |
| C46 | `run unit / ✓ C46 skips the model without a range or notes repo` | pass |
| C47 | `run unit / ✓ C47 stores fetch_failed and retries` | pass |
| C48 | `run unit / ✓ C48 a breaking verdict does not refuse` | pass |
| C49 | `run unit / ✓ C49 stores the confirmed analysis id` | pass |
| C50 | `run unit / ✓ C50 compose keeps the socket out of web` | pass |
| C51 | `run unit / ✓ C51 ships the diun configuration` | pass |
| C52 | `run unit / ✓ C52 readme lists the cutover in order` | pass |
| C53 | `run unit / ✓ C53 summary matches the counters` | pass |
| C53 | `run e2e / ✓ C53 summary answers with the token` | pass |
| C54 | `run e2e / ✓ C54 summary refuses without token` | pass |
| C55 | `run unit / ✓ C55 empty summary token never matches` | pass |
| C56 | `run e2e / ✓ C56 summary token cannot request updates` | pass |
| C57 | `run unit / ✓ C57 readme carries the homepage widget` | pass |
| Build | `npx tsc --noEmit` | pass |
| Build | `npx next build` | pass |

## Output

`Run unit` - exit 0

```
      Tests  49 passed (49)
   Start at  14:36:53
   Duration  2.05s (import 50%, tests 48%, transform 1%, worker 1%)

    Isolate  12 workers spawned · ~42ms startup each (spawn + environment, per file)
             at least ~458ms faster with isolate: false — reuses workers across files instead of one per file

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-11-29T17:36:53.240Z WARN [Better Auth]: [better-auth] Base URL is not set. Set the baseURL option or BETTER_AUTH_URL env, or use a dynamic baseURL with allowedHosts for multi-host setups. Without it the origin is derived from the incoming request, and callbacks and redirects may not work correctly.

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-11-29T17:36:53.285Z WARN [Better Auth]: [better-auth] Base URL is not set. Set the baseURL option or BETTER_AUTH_URL env, or use a dynamic baseURL with allowedHosts for multi-host setups. Without it the origin is derived from the incoming request, and callbacks and redirects may not work correctly.

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-11-29T17:36:53.368Z WARN [Better Auth]: Invalid password
```

`Run e2e` - exit 0

```
  ✓  12 [signed-in] › e2e/dashboard.spec.ts:26:1 › C15 empty state reads tudo em dia (86ms)
  ✓  13 [signed-in] › e2e/dashboard.spec.ts:33:1 › C16 phone width stacks rows without horizontal scroll (138ms)
  ✓  14 [signed-in] › e2e/dashboard.spec.ts:50:1 › C26 safe update queues and shows atualizando (128ms)
  ✓  15 [signed-in] › e2e/dashboard.spec.ts:59:1 › C39 finished requests update the row (3.4s)
  ✓  16 [signed-in] › e2e/dashboard.spec.ts:72:1 › C40 tentar de novo queues again (151ms)
  ✓  17 [signed-in] › e2e/dashboard.spec.ts:82:1 › C44 breaking dialog requires the acknowledgement (256ms)
  ✓  18 [signed-in] › e2e/dashboard.spec.ts:103:1 › C45 unknown verdict opens the dialog with the reason (116ms)
  ✓  19 [signed-in] › e2e/history.spec.ts:4:1 › C41 history lists newest requests first (148ms)

  19 passed (9.5s)
[WebServer] 2026-11-29T17:36:57.511Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] ⚠ "next start" does not work with "output: standalone" configuration. Use "node .next/standalone/server.js" instead.
[WebServer] 2026-11-29T17:36:58.891Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] 2026-11-29T17:36:58.978Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] 2026-11-29T17:36:59.840Z WARN [Better Auth]: Invalid password
```
