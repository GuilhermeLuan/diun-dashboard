# notes-rollback-remote-host proofs

**HEAD**: 91ab90d
**Tree**: clean
**Shell**: /bin/sh
**Result**: 53 pass, 6 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ [rh] C1:` | pass |
| C2 | `run unit / ✓ [rh] C2:` | pass |
| C3 | `run unit / ✓ [rh] C3:` | pass |
| C4 | `run unit / ✓ [rh] C4:` | pass |
| C5 | `run unit / ✓ [rh] C5:` | pass |
| C6 | `run e2e / ✓ [rh] C6:` | pass |
| C7 | `run e2e / ✓ [rh] C7:` | pass |
| C8 | `run e2e / ✓ [rh] C8:` | pass |
| C9 | `run e2e / ✓ [rh] C9:` | pass |
| C10 | `run unit / ✓ [rh] C10:` | pass |
| C11 | `run e2e / ✓ [rh] C11:` | pass |
| C12 | `run e2e / ✓ [rh] C12:` | pass |
| C13 | `run e2e / ✓ [rh] C13:` | pass |
| C14 | `run e2e / ✓ [rh] C14:` | pass |
| C15 | `run e2e / ✓ [rh] C15:` | pass |
| C16 | `run e2e / ✓ [rh] C16:` | pass |
| C17 | `run e2e / ✓ [rh] C17:` | pass |
| C18 | `run e2e / ✓ [rh] C18:` | pass |
| C19 | `run e2e / ✓ [rh] C19:` | pass |
| C20 | `run unit / ✓ [rh] C20:` | pass |
| C20 | `run e2e / ✓ [rh] C20:` | pass |
| C21 | `run unit / ✓ [rh] C21:` | pass |
| C22 | `run unit / ✓ [rh] C22:` | pass |
| C23 | `run unit / ✓ [rh] C23:` | pass |
| C24 | `run unit / ✓ [rh] C24:` | pass |
| C25 | `run unit / ✓ [rh] C25:` | pass |
| C26 | `run unit / ✓ [rh] C26:` | pass |
| C27 | `run unit / ✓ [rh] C27:` | pass |
| C28 | `run unit / ✓ [rh] C28:` | pass |
| C29 | `run unit / ✓ [rh] C29:` | pass |
| C30 | `run unit / ✓ [rh] C30:` | pass |
| C31 | `run unit / ✓ [rh] C31:` | pass |
| C32 | `run unit / ✓ [rh] C32:` | pass |
| C33 | `run unit / ✓ [rh] C33:` | pass |
| C34 | `run unit / ✓ [rh] C34:` | pass |
| C35 | `run unit / ✓ [rh] C35:` | pass |
| C36 | `run unit / ✓ [rh] C36:` | pass |
| C37 | `run unit / ✓ [rh] C37:` | pass |
| C38 | `run unit / ✓ [rh] C38:` | pass |
| C39 | `run unit / ✓ [rh] C39:` | pass |
| C40 | `run unit / ✓ [rh] C40:` | pass |
| C41 | `run e2e / ✓ [rh] C41:` | pass |
| C42 | `run e2e / ✓ [rh] C42:` | pass |
| C43 | `run unit / ✓ [rh] C43:` | pass |
| C44 | `run unit / ✓ [rh] C44:` | pass |
| C45 | `run unit / ✓ [rh] C45:` | pass |
| C46 | `run unit / ✓ [rh] C46:` | pass |
| C47 | `run unit / ✓ [rh] C47:` | pass |
| C48 | `run unit / ✓ [rh] C48:` | pass |
| C49 | `run unit / ✓ [rh] C49:` | pass |
| C50 | `run e2e / ✓ [rh] C50:` | pass |
| C51 | `run unit / ✓ [rh] C51:` | pass |
| C52 | `browser - reach the state, save captures/notes-panel.running.png` | **not judged** (screens.md) |
| C53 | `browser - reach the state, save captures/security-mark.running.png` | **not judged** (screens.md) |
| C54 | `browser - reach the state, save captures/history-rollback.running.png` | **not judged** (screens.md) |
| C55 | `browser - reach the state, save captures/rollback-dialog.running.png` | **not judged** (screens.md) |
| C56 | `browser - reach the state, save captures/rollback-states.running.png` | **not judged** (screens.md) |
| C57 | `browser - reach the state, save captures/remote-host.running.png` | **not judged** (screens.md) |
| Build | `npx tsc --noEmit` | pass |

## Output

`Run unit` - exit 0

```
      Tests  102 passed (102)
   Start at  12:19:44
   Duration  3.99s (import 60%, tests 37%, transform 2%, worker 1%)

    Isolate  20 workers spawned · ~44ms startup each (spawn + environment, per file)
             at least ~845ms faster with isolate: false — reuses workers across files instead of one per file

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-12-06T15:19:44.886Z WARN [Better Auth]: [better-auth] Base URL is not set. Set the baseURL option or BETTER_AUTH_URL env, or use a dynamic baseURL with allowedHosts for multi-host setups. Without it the origin is derived from the incoming request, and callbacks and redirects may not work correctly.

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-12-06T15:19:44.935Z WARN [Better Auth]: [better-auth] Base URL is not set. Set the baseURL option or BETTER_AUTH_URL env, or use a dynamic baseURL with allowedHosts for multi-host setups. Without it the origin is derived from the incoming request, and callbacks and redirects may not work correctly.

stderr | tests/unit/seed.test.ts > admin seed > C1 seeds exactly one admin and is idempotent
2026-12-06T15:19:45.023Z WARN [Better Auth]: Invalid password
```

`Run e2e` - exit 0

```
  ✓  38 [signed-in] › e2e/rollback.spec.ts:90:1 › [rh] C19: confirming posts the rollback and lists the unit as Revertendo; 409 and 422 keep the dialog (305ms)
  -  39 [signed-in] › e2e/screens.spec.ts:45:1 › notes-panel
  -  40 [signed-in] › e2e/screens.spec.ts:65:1 › security-mark
  -  41 [signed-in] › e2e/screens.spec.ts:104:1 › history-rollback
  -  42 [signed-in] › e2e/screens.spec.ts:110:1 › rollback-dialog
  -  43 [signed-in] › e2e/screens.spec.ts:119:1 › rollback-states
  -  44 [signed-in] › e2e/screens.spec.ts:138:1 › remote-host

  6 skipped
  38 passed (14.0s)
[WebServer] 2026-12-06T15:19:51.919Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] ⚠ "next start" does not work with "output: standalone" configuration. Use "node .next/standalone/server.js" instead.
[WebServer] 2026-12-06T15:19:53.641Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] 2026-12-06T15:19:53.731Z WARN [Better Auth]: [better-auth] Warning: your BETTER_AUTH_SECRET appears low-entropy. Use a randomly generated secret for production.
[WebServer] 2026-12-06T15:19:54.685Z WARN [Better Auth]: Invalid password
```
