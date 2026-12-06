# Notes panel, security mark, rollback and remote host verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at ee97003
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/unit/security.test.ts` `[rh] C1: keeps a security sentence only when it is literally in the notes` | yes |
| C2 | `tests/unit/security.test.ts` `[rh] C2: notes read with no security sentence store false` | yes |
| C3 | `tests/unit/security.test.ts` `[rh] C3: no notes read leaves security null and is not read again for it` | yes - `prerelease_only` is not among the cases, the other three reasons are |
| C4 | `tests/unit/security.test.ts` `[rh] C4: a pending analysis from before is read once more; a set or non-pending one is not` | no - only the happy re-read; a re-read whose GitHub or model call fails is not run, and it wipes the stored analysis (finding 2) |
| C5 | `tests/unit/security.test.ts` `[rh] C5: stores the verdict and the security mark independently` | yes |
| C6 | `e2e/notes.spec.ts` `[rh] C6: a row whose analysis found a security fix shows the Segurança mark beside its verdict` | yes |
| C7 | `e2e/notes.spec.ts` `[rh] C7: a row with the mark null or false shows no Segurança mark` | yes |
| C8 | `e2e/notes.spec.ts` `[rh] C8: clicking the row or the chevron opens the panel with its parts, and again closes it` | yes |
| C9 | `e2e/notes.spec.ts` `[rh] C9: the buttons of the row act without opening or closing the panel` | no - "Ignorar versão" and "Já atualizei" run with the confirm dismissed, so only "Atualizar" is shown to act; the others are shown not to toggle |
| C10 | `tests/unit/panel.test.ts` `[rh] C10: a row without a summary opens the reason, nenhuma releases and the link` | yes - unit level on `panelOf`; the word `nenhuma` as rendered is not asserted (only `releases: []`) |
| C11 | `e2e/notes.spec.ts` `[rh] C11: Enter or Space on the chevron toggles the panel and it exposes aria-expanded` | yes |
| C12 | `e2e/notes.spec.ts` `[rh] C12: a row with an update running still opens its panel and keeps its buttons disabled` | yes |
| C13 | `e2e/notes.spec.ts` `[rh] C13: a reload shows every panel closed` | yes |
| C14 | `e2e/notes.spec.ts` `[rh] C14: at 390 px the panel stacks its columns and the page does not scroll sideways` | yes |
| C15 | `e2e/rollback.spec.ts` `[rh] C15: only a unit's latest updated request that is ready, not undone and not busy has an enabled Rollback` | no - the "latest" rule is only exercised per container name; a unit with two containers (plan: "each unit") is not seeded (finding 1) |
| C16 | `e2e/rollback.spec.ts` `[rh] C16: a request whose image is gone or not checked yet shows Rollback disabled with the reason` | yes |
| C17 | `e2e/rollback.spec.ts` `[rh] C17: an older, an already undone and a non-updated request show a dash` | yes |
| C18 | `e2e/rollback.spec.ts` `[rh] C18: Rollback opens the dialog, confirm waits for the box and Cancelar sends nothing` | yes |
| C19 | `e2e/rollback.spec.ts` `[rh] C19: confirming posts the rollback and lists the unit as Revertendo; 409 and 422 keep the dialog` | yes |
| C20 | `tests/unit/hosts-board.test.ts` `[rh] C20: answers 202, 404, 422 not_rollbackable, 422 image_gone and 409` + `e2e/auth.spec.ts` `[rh] C20: the rollback route answers 401 without a session` | no - the "not the latest" case is a single-container unit, so the per-unit rule of AC 15/20 is not held (finding 1); 202 body asserts `container`/`status` only, not `id`/`requested_at` |
| C21 | `tests/unit/hosts-board.test.ts` `[rh] C21: lists a unit with a rollback queued or running even with no candidate` | yes - board level; the disabled actions are shown in e2e C19 |
| C22 | `tests/unit/rollback.test.ts` `[rh] C22: reverts from the recorded images and tag, not the compose backup, and takes no backup` | yes |
| C23 | `tests/unit/rollback.test.ts` `[rh] C23: a healthy rollback writes reverted with its detail, refreshing the inventory before done` | yes - the `Revertido` label and the "—" on the undone update are not asserted here, they are in analysis.test.ts and e2e C17 |
| C24 | `tests/unit/rollback.test.ts` `[rh] C24: an unhealthy rollback writes rollback_unhealthy and leaves the unit as it is` | yes |
| C25 | `tests/unit/rollback.test.ts` `[rh] C25: an image gone at execution writes failed naming it and touches nothing` | yes |
| C26 | `tests/unit/rollback.test.ts` `[rh] C26: a restart during a rollback puts the unit back as before and writes failed interrupted` | yes |
| C27 | `tests/unit/hosts-board.test.ts` `[rh] C27: after reverted the undone version is a candidate again, fixed and floating` | no - passes no analysis row, so "with the verdict and marks of its analysis" is not asserted; the last assertion only reads `lastRequest.outcome` |
| C28 | `tests/unit/rollback.test.ts` `[rh] C28: records on each container's latest updated request whether its previous images still exist` | no - "a host that does not answer keeps what it had" uses an `imageId` that throws; the real `makeHost.imageId` swallows errors and returns null, so a dead host gives `false` (finding 3) |
| C29 | `tests/unit/rollback.test.ts` `[rh] C29: an automatic rollback of a failed update keeps outcome rolled_back` | yes - outcome only; the label "Rollback feito" is held by analysis.test.ts and dashboard e2e |
| C30 | `tests/unit/migration.test.ts` `[rh] C30: opens a database created before this change, adds the columns and loses no row` | yes |
| C31 | `tests/unit/variant.test.ts` `[rh] C31: reads a tag as a version plus a listed variant` | yes |
| C32 | `tests/unit/variant.test.ts` `[rh] C32: a candidate has the same variant as the installed tag` | yes |
| C33 | `tests/unit/variant.test.ts` `[rh] C33: refuses a target whose variant differs from the installed one` | yes - `failed` and compose unchanged and no Docker call; the detail text is not asserted |
| C34 | `tests/unit/variant.test.ts` `[rh] C34: a fixed-tag update ends with the candidate tag, variant included` | yes |
| C35 | `tests/unit/variant.test.ts` `[rh] C35: the analyzer reads the range of a variant row without the variants` | yes |
| C36 | `tests/unit/variant.test.ts` `[rh] C36: the diun labels file carries the -cuda include_tags example` | yes |
| C37 | `tests/unit/remote.test.ts` `[rh] C37: reads every host and each row carries its host, the same name giving two rows` | yes |
| C38 | `tests/unit/remote.test.ts` `[rh] C38: a host that does not answer keeps its rows and is marked unreachable, the others still update` | yes |
| C39 | `tests/unit/remote.test.ts` `[rh] C39: probes remote hosts; an answer after silence marks reachable and runs that host's inventory` | yes - `probeHosts` only; the 5-minute cadence in `main.ts` is not under test |
| C40 | `tests/unit/remote.test.ts` `[rh] C40: a container absent from a reachable host's inventory is deleted` | yes |
| C41 | `e2e/remote.spec.ts` `[rh] C41: a remote row shows its host tag and an init01 row shows none` | yes |
| C42 | `e2e/remote.spec.ts` `[rh] C42: a row of an offline host shows Offline, the text and disabled actions with the reason` | yes |
| C43 | `tests/unit/hosts-board.test.ts` `[rh] C43: answers 202, 422 host_unreachable or 422 not_updatable; a missing host means init01` | yes |
| C44 | `tests/unit/remote.test.ts` `[rh] C44: every effect goes through the remote host and no path of it is opened locally` | yes - holds through the `Host` seam (init01's host is a throwing proxy); the SSH runner is checked by argv |
| C45 | `tests/unit/remote.test.ts` `[rh] C45: the backup is written, measured and pruned on its own host` | no - pruning is asserted with `toContain` of the oldest archive's `rm`, so removing all three would pass; "two newest kept" and the measure step are not asserted |
| C46 | `tests/unit/remote.test.ts` `[rh] C46: the label diun-dashboard.backup=false skips the backup, any other value keeps it` | yes - four values, single-service unit; my two-service run also holds |
| C47 | `tests/unit/remote.test.ts` `[rh] C47: a host that stops answering fails before the start, and rolls back without retry during the update` | yes |
| C48 | `tests/unit/hosts-board.test.ts` `[rh] C48: updatable_now and the safe batch skip rows of an unreachable host` | yes |
| C49 | `tests/unit/hosts-board.test.ts` `[rh] C49: ignoring a version on a remote row hides only that unit` | yes |
| C50 | `e2e/remote.spec.ts` `[rh] C50: Histórico shows the host tag beside a remote request's service` | yes |
| C51 | `tests/unit/rollback.test.ts` `[rh] C51: a rollback of an update on a remote host runs through that host` | yes |
| C52 | see screens.md | see screens.md |
| C53 | see screens.md | see screens.md |
| C54 | see screens.md | see screens.md |
| C55 | see screens.md | see screens.md |
| C56 | see screens.md | see screens.md |
| C57 | see screens.md | see screens.md |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1. The rollback rule is per container name, not per unit: an older `updated` request of a unit is offered and accepted when a newer one of the same unit was queued under another container name | `src/lib/rollback.ts:16` filters `x.container === r.container`; plan AC 15, 20 and Out of scope say "latest `updated` request of each unit". My run (throwaway, deleted): unit `srv`+`ml` (same project and notes_repo), update 1 on `srv`, update 2 on `ml`; `requestRollback(update 1)` returned `202`. A unit's request carries the primary's name, which can change between updates | compare by unit (`unitOf(hostOf(r), r.container)` names) in `latest`, and add a case with two containers of one unit to C15 and C20 | efdaf76 - `rollbackVerdict` compares by unit; C15 unit test `[rh] C15:` with a two-container unit |
| 2. A re-read of a pending analysis that fails destroys the stored analysis | `src/runner/analyzer.ts` rebuilds `values` from defaults then `fetch_failed`. My run: prior `breaking`, summary "old summary", releases `["v1.1.0"]`, `security` null; GitHub 502 on re-read; after: verdict `unknown`, summary null, releases null, reason `fetch_failed`. C4 covers only the successful re-read | on a failed re-read keep the prior row (skip the write when `prior` exists and the call failed), and add that case to C4 | efdaf76 - a failed re-read keeps the stored analysis; C4 test `a failed re-read keeps the stored analysis` |
| 3. `markRollbackReady` marks `rollback_ready` false when a host stops answering; its "keep what it had" branch is dead code | `src/runner/docker.ts` `imageId` does `.catch(() => "")` and returns null, so `markRollbackReady`'s `try/catch` never fires on a dead host; C28 passes only because its fake `imageId` throws. `main.ts` filters by `reachable` read after the inventory, which narrows the window but a host dropping between the inventory and the check still gives false | let `imageId` rethrow when Docker or SSH fails and return null only for "no such image" (or have `markRollbackReady` ping first), and make C28 use that real distinction | efdaf76 - `imageId` returns null only for no such image and rethrows otherwise; C28 test on the real `makeHost` |
| 4. `POST /api/updates/{id}/rollback` never answers `422 host_unreachable`, which the plan's Surface lists for it; no check names it | `src/lib/updates.ts` `requestRollback` has no host lookup; plan `## Surface`: "`422` carries `not_rollbackable`, `image_gone` or `host_unreachable`". A rollback for an offline host queues and the runner then writes `failed` "<host> não respondeu" | either refuse with `host_unreachable` before queueing (as `requestUpdate` does) and add it to C20, or record in the plan that rollback does not check | efdaf76 - `requestRollback` answers 422 `host_unreachable`; C20 case added |
| 5. C27 does not assert the analysis (verdict and marks) the offered version shows | `tests/unit/hosts-board.test.ts` C27 builds the board with `[]` analyses and reads `lastRequest.outcome` | pass a `breaking` + `security` analysis for the installed to undone range and assert the row's `analysis` | efdaf76 - C27 asserts the analysis verdict and marks of the offered version |
| 6. C45 pruning is asserted loosely and "measured" is not asserted | `tests/unit/remote.test.ts` C45: `expect(m.log).toContain("rm ...20261101...")`; nothing says the two newest stay | assert the `rm` lines equal exactly the oldest archive; assert the measure call through `makeHost` with a fake `Runner` | efdaf76 - C45 asserts exactly the oldest `rm` and the measure then archive calls through `makeHost` |
| 7. C9 does not show "Ignorar versão" and "Já atualizei" act | `e2e/notes.spec.ts` C9: `page.on("dialog", d => d.dismiss())`, so the confirm cancels and no request is made for those two | accept the confirm for one of them and assert its effect (dismissal row, or the recheck request) while the panel state is unchanged | efdaf76 - C9 accepts the confirm of Ignorar versão (dismissal stored) and Já atualizei (Verificando…) |
| 8. A one-character `security_excerpt` such as `.` counts as a literal substring and sets the mark | my run: notes "Fixes CVE-2026-1182: TLS verify.", model answers `.` gives `security` true, `security_excerpt` `.`. The rule as written in the plan allows it; C1 does not name a lower bound | decide a minimum length or a whole-sentence rule in the plan, then test it in C1 (observation, may be accepted as is) | efdaf76 - a security sentence needs 20 characters; C1 case `.`; plan Assumptions row |
