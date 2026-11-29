# Diun Dashboard checks

Build: `npx tsc --noEmit`; `npx next build`
Run unit: `npx vitest run --reporter=verbose`
Run e2e: `npx playwright test --reporter=list`
Plan: `.specs/features/diun-dashboard/plan.md`

57 checks in 7 slices · 6 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Login with the deploy-created account

**C1** - Seeding with `ADMIN_EMAIL`/`ADMIN_PASSWORD` creates exactly one user, and a second start creates none and keeps the password (AC 1)
Proof: run unit | ✓ C1 seeds exactly one admin and is idempotent

**C2** - Seeding without the variables and no user exits non-zero with `ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórios na primeira execução` (AC 2)
Proof: run unit | ✓ C2 refuses to start without admin variables

**C3** - Sign-up answers 403 and creates no user (AC 3)
Proof: run e2e | ✓ C3 sign-up is refused with 403

**C4** - Without a session `/` and `/historico` redirect 307 to `/login`, which matches `.specs/features/diun-dashboard/captures/login.png` (AC 4)
Proof: run e2e | ✓ C4 pages redirect to login without a session
Proof: browser - open `/login` signed out, save `captures/login.running.png`

**C5** - "Entrar" with the right credentials opens `/` with a session (AC 5)
Proof: run e2e | ✓ C5 signs in and lands on the dashboard

**C6** - Wrong credentials stay on `/login`, keep the email and show `E-mail ou senha incorretos.` (AC 6)
Proof: run e2e | ✓ C6 wrong password shows the error and keeps the email

**C7** - `POST /api/updates` and `GET /api/updates/{id}` without a session answer 401 with `unauthorized` (AC 7)
Proof: run e2e | ✓ C7 update routes answer 401 without a session

### S2 - Inventory on the dashboard

**C8** - An inventory run replaces `container` rows with one per running container and sets `refreshed_at` (AC 8)
Proof: run unit | ✓ C8 inventory replaces container rows

**C9** - Version resolution order tag, label, probe, ghcr digest, with `version_source` (AC 9)
Proof: run unit | ✓ C9 resolves version in order

**C10** - `tag_kind` fixed, floating, local-build by the plan's rule (AC 10)
Proof: run unit | ✓ C10 classifies tag kind

**C11** - `notes_repo` from the upstream map, else the sanitised source label (AC 11)
Proof: run unit | ✓ C11 sanitises notes repo

**C12** - `updatable` and `not_updatable_reason` database, local-build, self, no_compose (AC 12)
Proof: run unit | ✓ C12 decides updatability

**C13** - The dashboard matches `.specs/features/diun-dashboard/captures/dashboard.png`, non-updatable containers under "Só aviso" with no button (AC 13)
Proof: run e2e | ✓ C13 non-updatable containers are listed under só aviso without a button
Proof: browser - sign in with the e2e fixture, open `/`, save `captures/dashboard.running.png`

**C14** - Header reads `Inventário atualizado há <n> min · <x> atualizações hoje` (AC 14)
Proof: run unit | ✓ C14 formats the header line
Proof: run e2e | ✓ C14 header shows inventory age and updates today

**C15** - With no pending update the page shows `Tudo em dia` (AC 15)
Proof: run e2e | ✓ C15 empty state reads tudo em dia

**C16** - At 390 px rows stack, no horizontal scroll, counters in two columns, dialog full-screen (AC 16)
Proof: run e2e | ✓ C16 phone width stacks rows without horizontal scroll

### S3 - Diun notice becomes a pending update

**C17** - A notice with the right secret is stored and answers 204 (AC 17)
Proof: run unit | ✓ C17 stores a notice with the right secret

**C18** - Missing or wrong secret answers 401 and stores nothing (AC 18)
Proof: run unit | ✓ C18 rejects a wrong or missing secret

**C19** - A repeated (`image`, `digest`) answers 204 and stores no second row (AC 19)
Proof: run unit | ✓ C19 ignores a repeated notice

**C20** - A notice matches containers by repo, normalising Docker Hub prefixes (AC 20)
Proof: run unit | ✓ C20 matches notices to containers by repo

**C21** - A floating-tag notice with a new digest is the candidate `<installed> → <tag>` (AC 21)
Proof: run unit | ✓ C21 floating candidate from a new digest

**C22** - Fixed-tag candidate is the highest semver above installed; older ones superseded; rc ignored (AC 22)
Proof: run unit | ✓ C22 fixed candidate is the highest newer semver

**C23** - Pending order by days behind desc, ties by name (AC 23)
Proof: run unit | ✓ C23 orders pending by days behind

**C24** - Counters pending, atualizáveis agora, breaking, mais atrasado, precisa de atenção (AC 24)
Proof: run unit | ✓ C24 computes the counters

**C25** - A container on its candidate version has no pending row (AC 25)
Proof: run unit | ✓ C25 drops the candidate once installed

### S4 - Update from the dashboard

**C26** - "Atualizar" on a safe row posts, gets 202 and shows `Atualizando` and the disabled `Atualizando…` (AC 26)
Proof: run e2e | ✓ C26 safe update queues and shows atualizando

**C27** - Unknown or non-updatable container answers 422 `not_updatable` and queues nothing (AC 27)
Proof: run unit | ✓ C27 refuses a non-updatable container

**C28** - A queued or running request for the same unit answers 409 with that request (AC 28)
Proof: run unit | ✓ C28 refuses a second request for the same unit

**C29** - The 11th and 12th requests of one São Paulo day answer 202 and no `refused` row is stored (AC 29)
Proof: run unit | ✓ C29 has no daily limit

**C30** - The runner runs one request at a time, oldest first, setting `started_at` (AC 30)
Proof: run unit | ✓ C30 claims the oldest queued request once

**C31** - The unit is the container plus same-project same-notes_repo containers; network-attached ones restart (AC 31)
Proof: run unit | ✓ C31 resolves the update unit

**C32** - Fixed-tag update copies the compose file to `.diun-dashboard.bak` and changes only the unit's `image:` tags (AC 32)
Proof: run unit | ✓ C32 edits only the unit image tags and keeps a copy

**C33** - Nothing new pulled restores the file and finishes `no_update` (AC 33)
Proof: run unit | ✓ C33 finishes no_update when nothing is pulled

**C34** - Backup archives named volumes and bind mounts inside the project dir to the named path, mode 600, 2 kept (AC 34)
Proof: run unit | ✓ C34 selects backup mounts inside the project
Proof: run unit | ✓ C34 names the archive and keeps two

**C35** - Over 2048 MB or a backup error restores and finishes `backup_failed` (AC 35)
Proof: run unit | ✓ C35 finishes backup_failed and restores

**C36** - Healthy within 180 s finishes `updated` with backup and previous ids (AC 36)
Proof: run unit | ✓ C36 finishes updated when healthy

**C37** - Unhealthy rolls back and finishes `rolled_back` or `rollback_unhealthy` (AC 37)
Proof: run unit | ✓ C37 rolls back an unhealthy unit

**C38** - A request found `running` at runner start with saved state gets its compose file, image tags and containers back and finishes `rolled_back`; without saved state `failed` / `interrupted` (AC 38)
Proof: run unit | ✓ C38 rolls back interrupted requests

**C58** - A `compose up` failing after the stop restores the compose file, retags, recreates and finishes `rolled_back` with the error in `detail` (AC 58)
Proof: run unit | ✓ C58 rolls back an error after the stop

**C59** - Of five pending rows (safe, safe+queued, safe+rolled_back, breaking, unknown) only the plain safe one is in the batch (AC 59)
Proof: run unit | ✓ C59 picks the safe rows for the batch button

**C60** - A network dependent is recreated with `--force-recreate` after the update and after the rollback, never `restart`ed (AC 60)
Proof: run unit | ✓ C60 recreates network dependents

**C61** - With the fixture, `Atualizar 3 seguras` then `Confirmar 3 atualizações` queues sonarr, traefik and radarr and the button leaves (AC 59)
Proof: run e2e | ✓ C61 batch button queues every safe row

**C39** - A finished request shows on the row: `updated` leaves Pendentes, `rolled_back` shows `Rollback feito` and `Tentar de novo` (AC 39)
Proof: run e2e | ✓ C39 finished requests update the row

**C40** - `Tentar de novo` queues the same container again, confirming when not safe (AC 40)
Proof: run e2e | ✓ C40 tentar de novo queues again

**C41** - "Histórico" matches `.specs/features/diun-dashboard/captures/history.png`, newest 100, the seven result labels (AC 41)
Proof: run unit | ✓ C41 maps outcomes to history labels
Proof: run e2e | ✓ C41 history lists newest requests first
Proof: browser - open "Histórico" with the e2e fixture, save `captures/history.running.png`

### S5 - Breaking-change verdict before updating

**C42** - Releases above installed up to candidate, no pre-releases, newest 20, one DeepSeek call per range (AC 42)
Proof: run unit | ✓ C42 selects the release range
Proof: run unit | ✓ C42 analyses a range only once

**C43** - An excerpt not literally in the notes stores `unknown` / `unverified_excerpt` (AC 43)
Proof: run unit | ✓ C43 rejects an unverified excerpt

**C44** - "Revisar e atualizar" opens the dialog of `.specs/features/diun-dashboard/captures/confirm-breaking.png`; confirm disabled until checked; Cancelar queues nothing (AC 44)
Proof: run e2e | ✓ C44 breaking dialog requires the acknowledgement
Proof: browser - open the Immich dialog with the e2e fixture, save `captures/confirm-breaking.running.png`

**C45** - "Atualizar" on unknown or unanalysed opens the same dialog with the reason instead of the excerpt (AC 45)
Proof: run e2e | ✓ C45 unknown verdict opens the dialog with the reason

**C46** - Reason sentences per `unknown` reason, and no DeepSeek call for `no_range` / `no_notes_repo` (AC 46)
Proof: run unit | ✓ C46 maps unknown reasons to sentences
Proof: run unit | ✓ C46 skips the model without a range or notes repo

**C47** - GitHub or DeepSeek failure or a 60 s timeout stores `fetch_failed` and retries next run (AC 47)
Proof: run unit | ✓ C47 stores fetch_failed and retries

**C48** - A verdict never refuses an update (AC 48)
Proof: run unit | ✓ C48 a breaking verdict does not refuse

**C49** - A request confirmed from the dialog stores `analysis_id` (AC 49)
Proof: run unit | ✓ C49 stores the confirmed analysis id

### S6 - Running on init01

**C50** - `compose.yaml`: `web` has no docker socket and no host bind mount; `runner` publishes no port (AC 50)
Proof: run unit | ✓ C50 compose keeps the socket out of web

**C51** - The shipped Diun config has the webhook with `X-Diun-Secret`, keeps Telegram, and the three watch-repo labels (AC 51)
Proof: run unit | ✓ C51 ships the diun configuration

**C52** - README lists the four cutover steps in order (AC 52)
Proof: run unit | ✓ C52 readme lists the cutover in order

### S7 - Summary on Homepage

**C53** - `GET /api/summary` with the token answers 200 with the six fields as the counters (AC 53)
Proof: run unit | ✓ C53 summary matches the counters
Proof: run e2e | ✓ C53 summary answers with the token

**C54** - No token and no session answers 401 `unauthorized` (AC 54)
Proof: run e2e | ✓ C54 summary refuses without token

**C55** - With `SUMMARY_TOKEN` unset every token request answers 401 (AC 55)
Proof: run unit | ✓ C55 empty summary token never matches

**C56** - The summary token cannot call the update routes (AC 56)
Proof: run e2e | ✓ C56 summary token cannot request updates

**C57** - README carries the Homepage customapi entry with the four mappings (AC 57)
Proof: run unit | ✓ C57 readme carries the homepage widget

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `POST /api/diun` statuses (2) | 204 C17 · 401 C18 | - |
| `POST /api/updates` statuses (5) | 202 C26 · 409 C28 · 422 C27 · 429 C29 · 401 C7 | - |
| `GET /api/updates/{id}` statuses (3) | 200 C39 · 404 C7 · 401 C7 | - |
| `GET /` statuses (2) | 200 C5 · 307 C4 | - |
| `GET /historico` statuses (2) | 200 C41 · 307 C4 | - |
| `GET /login` statuses (1) | 200 C4 | - |
| `GET /api/summary` statuses (2) | 200 C53 · 401 C54 | - |
| Landing doors (6) | SQLite schema C8 · two containers C50 · compose edit C32 · DeepSeek C42 · Diun contract C17 · summary contract C53 | - |
| version sources (4) | tag C9 · label C9 · probe C9 · digest C9 | - |
| tag kinds (3) | fixed C10 · floating C10 · local-build C10 | - |
| not_updatable reasons (4) | database C12 · local-build C12 · self C12 · no_compose C12 | - |
| notes_repo examples (3) | `.git` url C11 · foreign host C11 · `..` C11 | - |
| request outcomes (6) | updated C36 · no_update C33 · backup_failed C35 · rolled_back C37 C38 C58 · rollback_unhealthy C37 · failed C38 | - |
| history labels (7) | Atualizado · Rollback feito · Precisa de atenção · Backup falhou · Sem novidade · Recusado · Falhou - C41 table-driven over 7 | - |
| unknown reasons (4) | no_range C46 · no_notes_repo C46 · fetch_failed C46 C47 · unverified_excerpt C43 C46 | - |
| verdicts (3) | breaking C44 · safe C26 · unknown C45 | - |
| unit examples (3) | immich C31 · gluetun C31 · sonarr C31 | - |
| fixed candidate examples (3) | v3.5.0 over v3.4.3 C22 · v3.4.1 C22 · rc C22 | - |
| source controls: login (3) | E-mail C5 C6 · Senha C5 C6 · Entrar C5 | - |
| source controls: dashboard (4) | Atualizar C26 · Revisar e atualizar C44 · Tentar de novo C40 · tabs Pendentes/Histórico C41 | - |
| source controls: confirm-breaking (3) | checkbox C44 · Cancelar C44 · Atualizar mesmo assim C44 | - |
| startup config: env and DB (2 assemblies) | web entry `scripts/start-web.mjs` C1 C2 · e2e harness C5 | - |

## Swept

- validation: C11, C18, C27
- failure modes: C33, C35, C37, C38
- idempotency: C1, C19, C42
- authorization: C3, C7, C54, C55, C56
- concurrency: C28, C30
- data lifecycle: C8, C25, C34
- dependency failure: C47
- state transitions: C30, C38, C39
- observability: n/a - the plan asks for no logging beyond outcomes stored in `update_request.detail`, proven by C35 and C37

## Handoff

- **Settled mid-build:** floating rows show the newest analysed release tag (AD-006, user: "Show the version (Recommended)"); row order stays days behind (AD-007, user: "Days behind (Recommended)"); the nine rows left after screens round 2 are approved differences (AD-008, user: "aprova todas as 9 como diferenças")
- **Dispatched:** Verifier (fresh sub-agent, HEAD 5629980) and screens sub-agent (round 1, HEAD 5629980), 2026-11-29
- **Boundary:** none closed yet
- **Abandoned:** none
- **Walked:** not yet
