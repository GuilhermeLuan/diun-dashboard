# Notes panel, security mark, rollback and remote host checks

Build: `npx tsc --noEmit`
Run unit: `npx vitest run --reporter=verbose`
Run e2e: `npx playwright test --reporter=list`
Plan: `.specs/features/notes-rollback-remote-host/plan.md`

57 checks in 5 slices · 6 one-way doors · 0 open

## Checks

### S1 - A security mark on an update that fixes one

**C1** - A security sentence found literally in the notes is stored with `security` true; a changed or empty one stores false (AC 1)
Proof: run unit | ✓ [rh] C1:

**C2** - Notes read with no security sentence store `security` false and `security_excerpt` null (AC 2)
Proof: run unit | ✓ [rh] C2:

**C3** - When no notes were read `security` stays null and the analysis is not read again for it (AC 3)
Proof: run unit | ✓ [rh] C3:

**C4** - A pending analysis with `security` null and releases read is read once more; a set one or a non-pending one is not (AC 4)
Proof: run unit | ✓ [rh] C4:

**C5** - `verdict` and `security` are stored independently (AC 5)
Proof: run unit | ✓ [rh] C5:

**C6** - A pending row with `security` true shows the `Segurança` mark beside its verdict (AC 6)
Proof: run e2e | ✓ [rh] C6:

**C7** - A row with `security` null or false shows no `Segurança` mark (AC 7)
Proof: run e2e | ✓ [rh] C7:

### S2 - A notes panel on the row

**C8** - Clicking the row outside its buttons, or the chevron, opens the panel with its parts in order and clicking again closes it (AC 8)
Proof: run e2e | ✓ [rh] C8:

**C9** - The row's three buttons act without opening or closing the panel (AC 9)
Proof: run e2e | ✓ [rh] C9:

**C10** - A row without a summary opens a panel with the reason text, `nenhuma` releases and the link (AC 10)
Proof: run unit | ✓ [rh] C10:

**C11** - Enter or Space on the chevron toggles the panel and it exposes `aria-expanded` (AC 11)
Proof: run e2e | ✓ [rh] C11:

**C12** - A row with an update running still opens its panel and keeps its buttons disabled (AC 12)
Proof: run e2e | ✓ [rh] C12:

**C13** - A reload shows every panel closed (AC 13)
Proof: run e2e | ✓ [rh] C13:

**C14** - At 390 px the panel stacks its columns and the page does not scroll horizontally (AC 14)
Proof: run e2e | ✓ [rh] C14:

### S3 - Rollback of the last update

**C15** - `/historico` shows an enabled "Rollback" only on a unit's latest `updated` request that is ready, not undone and not busy (AC 15)
Proof: run e2e | ✓ [rh] C15:
Proof: run unit | ✓ [rh] C15:

**C16** - A request whose `rollback_ready` is false or null shows "Rollback" disabled with "Imagem antiga removida do host" (AC 16)
Proof: run e2e | ✓ [rh] C16:

**C17** - Older, already undone and non-`updated` requests show "—" (AC 17)
Proof: run e2e | ✓ [rh] C17:

**C18** - "Rollback" opens the dialog; confirm stays disabled until the box is ticked; "Cancelar" sends nothing (AC 18)
Proof: run e2e | ✓ [rh] C18:

**C19** - Confirming posts the rollback, closes the dialog on `202` and lists the unit as "Revertendo"; `409` and `422` keep the dialog with the message (AC 19)
Proof: run e2e | ✓ [rh] C19:

**C20** - `POST /api/updates/{id}/rollback` answers 202, 404, 422 `not_rollbackable`, 422 `image_gone`, 409 and 401 by the plan's rules (AC 20)
Proof: run unit | ✓ [rh] C20:
Proof: run e2e | ✓ [rh] C20:

**C21** - While a rollback is queued or running the unit is listed with "Revertendo" and disabled actions even without a candidate (AC 21)
Proof: run unit | ✓ [rh] C21:

**C22** - The runner reverts from the recorded images and tag, never from the compose backup copy, recreates the unit and takes no backup (AC 22)
Proof: run unit | ✓ [rh] C22:

**C23** - A healthy rollback writes `reverted` with its detail, refreshes the inventory first, and "Histórico" shows `Revertido` and "—" on the undone update (AC 23)
Proof: run unit | ✓ [rh] C23:

**C24** - An unhealthy rollback writes `rollback_unhealthy` and leaves the unit as it is (AC 24)
Proof: run unit | ✓ [rh] C24:

**C25** - A previous image gone at execution writes `failed` naming it and touches nothing (AC 25)
Proof: run unit | ✓ [rh] C25:

**C26** - A runner restart during a rollback puts the unit back as before and writes `failed` `interrupted` (AC 26)
Proof: run unit | ✓ [rh] C26:

**C27** - After `reverted` the undone version is a candidate again, fixed and floating (AC 27)
Proof: run unit | ✓ [rh] C27:

**C28** - The runner sets `rollback_ready` on each unit's latest `updated` request from the images that still exist (AC 28)
Proof: run unit | ✓ [rh] C28:

**C29** - An automatic rollback keeps outcome `rolled_back` and its label "Rollback feito" (AC 29)
Proof: run unit | ✓ [rh] C29:

**C30** - A database created before this change opens with the new columns and defaults and loses no row (AC 30)
Proof: run unit | ✓ [rh] C30:

### S4 - A tag's variant is part of its version

**C31** - A tag is a version plus an optional listed variant; `-beta` and `-rc1` are not versions (AC 31)
Proof: run unit | ✓ [rh] C31:

**C32** - A variant container's candidate has the same variant (AC 32)
Proof: run unit | ✓ [rh] C32:

**C33** - A target whose variant differs from the installed one is refused with `failed`, compose unchanged (AC 33)
Proof: run unit | ✓ [rh] C33:

**C34** - A fixed-tag update ends with the candidate tag, variant included (AC 34)
Proof: run unit | ✓ [rh] C34:

**C35** - The analyzer reads the range of a variant row without the variants (AC 35)
Proof: run unit | ✓ [rh] C35:

**C36** - `fixed-tag-labels.yml` carries the `-cuda` include_tags example (AC 36)
Proof: run unit | ✓ [rh] C36:

### S5 - A second host, pc-console

**C37** - The inventory reads every host and each row carries its host; the same name on two hosts gives two rows (AC 37)
Proof: run unit | ✓ [rh] C37:

**C38** - A host that does not answer keeps its rows and is marked unreachable; the others still update (AC 38)
Proof: run unit | ✓ [rh] C38:

**C39** - Hosts are probed every 5 minutes; an answer after silence marks reachable and runs that host's inventory (AC 39)
Proof: run unit | ✓ [rh] C39:

**C40** - A container absent from a reachable host's inventory is deleted (AC 40)
Proof: run unit | ✓ [rh] C40:

**C41** - A remote row shows its host tag; an init01 row shows none (AC 41)
Proof: run e2e | ✓ [rh] C41:

**C42** - A row of an offline host shows "Offline", the text with the time, and disabled actions with the reason (AC 42)
Proof: run e2e | ✓ [rh] C42:

**C43** - `POST /api/updates` with a host answers 202, 422 `host_unreachable` or 422 `not_updatable`; `host` omitted means `init01` (AC 43)
Proof: run unit | ✓ [rh] C43:

**C44** - Every effect of a remote request goes through that host and no host path is opened locally (AC 44)
Proof: run unit | ✓ [rh] C44:

**C45** - A remote backup is written, measured and pruned on its own host (AC 45)
Proof: run unit | ✓ [rh] C45:

**C46** - The label `diun-dashboard.backup=false` skips the backup; any other value keeps it (AC 46)
Proof: run unit | ✓ [rh] C46:

**C47** - A host that stops answering before the start writes `failed`; during the update `rollback_unhealthy`, no retry (AC 47)
Proof: run unit | ✓ [rh] C47:

**C48** - `updatable_now` and "Atualizar seguras" skip rows of an unreachable host (AC 48)
Proof: run unit | ✓ [rh] C48:

**C49** - Ignoring a version on a remote row hides only that unit (AC 49)
Proof: run unit | ✓ [rh] C49:

**C50** - "Histórico" shows the host tag beside a remote request's service (AC 50)
Proof: run e2e | ✓ [rh] C50:

**C51** - A rollback of an update on a remote host runs through that host (AC 51)
Proof: run unit | ✓ [rh] C51:

### Pictures

**C52** - The open panel matches `.specs/features/notes-rollback-remote-host/captures/notes-panel.png` (AC 8)
Proof: browser - reach the state, save captures/notes-panel.running.png

**C53** - The security mark and citation match `.specs/features/notes-rollback-remote-host/captures/security-mark.png` (AC 6, AC 8)
Proof: browser - reach the state, save captures/security-mark.running.png

**C54** - The history with the Rollback button matches `.specs/features/notes-rollback-remote-host/captures/history-rollback.png` (AC 15)
Proof: browser - reach the state, save captures/history-rollback.running.png

**C55** - The confirmation dialog matches `.specs/features/notes-rollback-remote-host/captures/rollback-dialog.png` (AC 18)
Proof: browser - reach the state, save captures/rollback-dialog.running.png

**C56** - "Revertendo", `Revertido` and the offered version match `.specs/features/notes-rollback-remote-host/captures/rollback-states.png` (AC 21, AC 23, AC 27)
Proof: browser - reach the state, save captures/rollback-states.running.png

**C57** - The host tag and the Offline row match `.specs/features/notes-rollback-remote-host/captures/remote-host.png` (AC 41, AC 42)
Proof: browser - reach the state, save captures/remote-host.running.png

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `POST /api/updates/{id}/rollback` statuses (6) | 202 C20 · 404 C20 · 409 C20 · 422 `not_rollbackable` C20 · 422 `image_gone` C20 · 401 C20 | - |
| `POST /api/updates` statuses (4) | 202 C43 · 409 C43 · 422 `host_unreachable` C43 · 422 `not_updatable` C43 | - |
| new outcomes and results (3) | `reverted` C23 · `rollback_unhealthy` C24 · `failed` C25 C26 C47 | - |
| rollback not ready reasons (3) | false C16 · null C16 · gone at run C25 | - |
| source controls: row (5) | row click C8 · chevron C8 C11 · "Atualizar" C9 · "Já atualizei" C9 · "Ignorar versão" C9 | - |
| source controls: history and dialog (4) | "Rollback" C18 · checkbox C18 · "Cancelar" C18 · "Voltar para <version>" C19 | - |
| tag variant examples (6) | `v3.4.2-cuda` C31 · `v3.4.2-beta` C31 · `v3.4.2-rc1` C31 · `6.4.4.10685-ls321` C31 · notice with same variant C32 · notice without variant C32 | - |
| security cases, AC 1 (3 examples) | literal C1 · one word changed C1 · empty C1 | - |
| analysis cases, AC 4 (3 examples) | pending null C4 · set C4 · not pending C4 | - |
| probe cases, AC 39 (3 examples) | fails then offline C39 · answers then reachable C39 · still failing C39 | - |
| backup label values, AC 46 (4) | `false` C46 · `true` C46 · `False` C46 · absent C46 | - |
| `container` read by host (2 hosts) | init01 C37 · pc-console C37 | - |
| capture states (6 captures) | notes-panel C52 · security-mark C53 · history-rollback C54 · rollback-dialog C55 · rollback-states C56 · remote-host C57 | - |
| startup config: schema bootstrap (2 assemblies) | web `db()` C30 · runner `openDb` C30 | - |
| doors in `Landing` (6) | 1 C30 C37 · 2 C20 · 3 C1 · 4 C44 · 5 C46 · 6 C31 | - |

## Swept

- validation: C1, C20, C43
- failure modes: C24, C25, C26, C47
- idempotency: C20 (a second rollback of an undone update is refused), C4
- authorization: C20 (`401` without a session); `POST /api/updates` keeps its existing guard
- concurrency: C20 (`409` while the unit is queued or running); the claim is the existing one-at-a-time
- data lifecycle: C30, C40
- dependency failure: C38, C47 (host down), C3 (no notes)
- state transitions: C20, C21, C23, C39
- observability: n/a - no logging requirement in the plan

## Handoff

- **Settled mid-build:** the breaking box of the panel reads "Trecho de <versão> · release notes" - user: "Trecho de <versão> · release notes (Recomendado)" (AD-012); the existing e2e C13 and C16 were already failing at the start (ghost buttons added by an earlier commit) and now name the "Atualizar" button
- **Dispatched:** the Verifier and the screens sub-agent (round 1), both at 91ab90d - returned; the fix pass is efdaf76; screens round 2 (the same sub-agent, resumed) at d533d24 - returned, every picture matches
- **Boundary:** C1-C57 closed; every finding closed at efdaf76. Pictures: `SCREENS=1 npx playwright test e2e/screens.spec.ts` saves the cropped cards, then `node .specs/features/notes-rollback-remote-host/captures/frame.mjs` sets each one, unscaled, on a canvas of its capture's size
- **Abandoned:** none
- **Walked:** drove the built app through Playwright against the e2e fixture database, at 1200 px (the captures) and 390 px: sign in, Pendentes with each panel opened by the row, the chevron, Enter and Space; Histórico with Rollback enabled, disabled and dashed, the dialog cancelled and confirmed (409 and 422 shown, then 202 and the redirect to Pendentes with the unit as Revertendo); a pc-console row online and offline; the existing nav between Pendentes and Histórico and the login redirect still work (e2e C4, C5, C41)
