# Diun Dashboard

**Approved**: 2026-11-29 - user: "certo, /tlc-implement plano aprovado."

> Build this with **tlc-implement**. Every criterion becomes a check with a proof; nothing under
> the open questions is settled while building.

## Problem

Guilherme runs 46 containers on init01. Diun tells him on Telegram when an image changes, but before
each update he has to open the app's GitHub releases to find out whether something breaks, so he
postpones updates instead of doing them: 95 Diun events piled up between 2026-11-07 and 2026-11-29
(87 `update`, 8 `new`; gluetun alone 13), read from homelab-guardian's event log. The apps where a
breaking change hurts most (Immich, OpenCloud, Komodo) use fixed tags, and nothing tells him a newer
tag exists, because Diun only watches the running tag.

When this ships, he opens one page, sees every pending update with a verdict on whether its release
notes contain a breaking change and the sentence that says so, and updates from that page, with a
backup taken first and the old version put back if the new one does not come up healthy.

## Shape

This reuses homelab-guardian's behaviour (version resolution order, backup before update, health
check with rollback, daily limit) ported into this repository, and the estudo-livre stack (Next.js,
Better Auth, Drizzle) instead of inventing a new one. The rules that change what the user sees -
which containers are updatable, the candidate version, the update unit, the verdict, the pending
list's order and the counters - run in plain TypeScript modules with no Docker or HTTP inside, so
vitest reaches them with fixtures.

1. Diun POSTs a notice -> `DiunWebhookRoute` (new) - checks `X-Diun-Secret`, persists `UpdateEvent` (door 1)
2. `Inventory` (new, runner) - every 6 h and after each update reads Docker, resolves version, tag kind, `notes_repo`, updatability; replaces `Container` rows (door 1)
3. `CandidateRules` (new) - from `Container` and `UpdateEvent` decides each container's candidate version and days behind
4. `ReleaseAnalyzer` (new, runner) - for each candidate with a range, fetches GitHub releases, asks DeepSeek, verifies the excerpt, persists `ReleaseAnalysis` (door 1, door 4)
5. user opens `/` -> `DashboardPage` (new) - reads the four tables, renders pending, "Só aviso", counters and history
6. user confirms -> `UpdatesRoute` (new) - refuses or inserts `UpdateRequest` `queued` (door 1)
7. `UpdateRunner` (new, runner) - claims one `queued` request, resolves the unit, edits the tag or pulls, backs up, recreates, health-checks, rolls back on failure, writes the outcome (door 3)
8. out: `DashboardPage` polls `GET /api/updates/{id}` until `done`, then shows the outcome on the row and in "Histórico"

```mermaid
flowchart LR
    D[Diun] -->|1. webhook| W["DiunWebhookRoute (new)"]
    W --> DB[(SQLite)]
    I["Inventory (new)"] -->|2. Container| DB
    DB --> C["CandidateRules (new)"]
    C -->|3. candidates| A["ReleaseAnalyzer (new)"]
    A -->|4. ReleaseAnalysis| DB
    U((user)) -->|5. open /| P["DashboardPage (new)"]
    P --> C
    U -->|6. confirm| R["UpdatesRoute (new)"]
    R -->|UpdateRequest queued| DB
    DB -->|7. claim| X["UpdateRunner (new)"]
    X -->|compose / docker| H[init01]
    X -->|outcome| DB
    P -->|8. poll| R
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing exists in this repository yet |
| stored data | nothing to migrate; homelab-guardian's results log is not imported |
| readers | Diun on init01 gets a webhook notifier and watch-repo labels on fixed-tag stacks (S6); homelab-guardian's two crons and Diun's script notifier are switched off at cutover (S6) |
| host files | the runner edits the image tag in compose files under `/home/guilherme/*` for fixed-tag updates (door 3) |

```mermaid
erDiagram
    Container ||--o{ UpdateEvent : "matched by repo"
    Container ||--o{ UpdateRequest : "named in"
    ReleaseAnalysis ||--o{ UpdateRequest : "shown when confirmed"
    UpdateEvent ||--o| UpdateEvent : "superseded by"
```

New: `Container`, `UpdateEvent`, `ReleaseAnalysis`, `UpdateRequest`, plus Better Auth's own tables.
One-way constraints: `UpdateEvent` unique on (`image`, `digest`); `ReleaseAnalysis` unique on
(`notes_repo`, `from_version`, `to_version`) (door 1).

```mermaid
stateDiagram-v2
    [*] --> queued : user confirms, unit idle
    queued --> running : runner claims (one at a time)
    running --> done : outcome updated, no_update, backup_failed, rolled_back, rollback_unhealthy, failed
    running --> done : runner starts and finds it running (failed, interrupted)
    done --> [*]
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/diun` | Diun webhook JSON (`status`, `image`, `digest`, `created`, `platform`, `metadata`), header `X-Diun-Secret` | empty | `204`, `401` | Diun with the shared secret; anyone else gets `401` |
| `POST /api/updates` | `{ "container": "<name>" }` | `{ "id", "container", "status", "requested_at" }` | `202`, `409`, `422`, `429`, `401` | the logged-in user; no session gets `401` |
| `GET /api/updates/{id}` | - | `{ "id", "container", "status", "outcome", "detail", "backup", "finished_at" }` | `200`, `404`, `401` | the logged-in user; no session gets `401` |
| `GET /` | - | dashboard page, tab "Pendentes" | `200`, `307` to `/login` | the logged-in user |
| `GET /historico` | - | dashboard page, tab "Histórico" | `200`, `307` to `/login` | the logged-in user |
| `GET /login` | - | login page | `200` | anyone |
| `GET /api/summary` | header `X-Summary-Token` | `{ "pending", "updatable_now", "breaking", "oldest_days", "oldest_container", "attention" }` | `200`, `401` | Homepage with the read-only token, or the logged-in user; anyone else gets `401` |

Every error body is `{ "error": "<code>", "message": "<pt-BR sentence>" }`. Sign-up through Better
Auth answers `403`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. SQLite schema shared by web and runner | one file at `/data/diun-dashboard.db` in a named volume mounted by both containers, WAL mode; tables `container`, `update_event`, `release_analysis`, `update_request` with the columns of `.design/diun-dashboard.md`; enums stored as text | Postgres - one more container and dump for a single-user tool (Key decision 8) |
| 2. Two containers from one image | `compose.yaml` services `web` (Traefik labels, no `/var/run/docker.sock`, no host bind mounts) and `runner` (docker socket, `/home/guilherme:/home/guilherme`, no published ports) (AD-001) | one container with the socket - the page is exposed through Traefik |
| 3. Runner writes users' compose files | for a fixed-tag update, only the `image:` tag of the unit's services changes; the file is copied to `<file>.diun-dashboard.bak` first and restored on rollback or backup failure | pinning by digest in a separate override file - leaves the compose file lying about what runs |
| 4. DeepSeek as a dependency | OpenAI-compatible chat API, env `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` default `deepseek-chat`; response must be JSON `{ "verdict", "excerpt", "summary" }` | a local model - init01 has no spare GPU and the user asked for DeepSeek |
| 6. Summary contract read by Homepage | `GET /api/summary` → `{ "pending": int, "updatable_now": int, "breaking": int, "oldest_days": int, "oldest_container": string \| null, "attention": int }`; token in env `SUMMARY_TOKEN`, read-only | reusing the session cookie - Homepage cannot log in |
| 5. Diun notice contract | Diun webhook notifier, method `POST`, header `X-Diun-Secret: <DIUN_WEBHOOK_SECRET>` | Diun script notifier writing a file the runner tails - unauthenticated and invisible to the web side |

- Added in the build: `update_request.from_version` (text, nullable) keeps the version installed when the request was made, so "Histórico" shows `<from> → <to>` after the inventory has moved on
- Added in the build: env `BACKUP_DIR` (default `/home/guilherme/diun-dashboard/backups`) and `DASHBOARD_HOST` (default `updates.dosk-homelab.com.br`, the Traefik host and the Diun webhook endpoint)
- Added after deploy: versions compare on up to four numeric parts after dropping `release-`, LinuxServer's `-ls<n>` and anything after `_`, so `6.4.4.10685-ls321` meets the GitHub tag `v6.4.4.10685`; a `no_range` analysis is retried on each inventory run like `fetch_failed`
- Added after deploy: an image `ghcr.io/<owner>/<name>` with no source label gets `notes_repo` `<owner>/<name>`
- Nothing else in this change is hard to reverse

## Criteria

### S1: Login with the deploy-created account (P1)

Only Guilherme's account, created at deploy, gets past the login page.

**Acceptance Criteria**

1. WHEN the web container starts with `ADMIN_EMAIL` and `ADMIN_PASSWORD` set and no user exists THEN the system SHALL create exactly one user with that email
   - no user yet → 1 user created; user already exists with that email → 0 created, password unchanged; started a second time → still 1 user
2. IF the web container starts without `ADMIN_EMAIL` or `ADMIN_PASSWORD` and no user exists THEN the system SHALL exit with a non-zero code and log `ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórios na primeira execução`
3. WHEN anyone calls the sign-up endpoint THEN the system SHALL answer `403` and create no user
4. WHEN a visitor without a session opens `/` or `/historico` THEN the system SHALL redirect with `307` to `/login` and show the login screen in `.specs/features/diun-dashboard/captures/login.png`
5. WHEN Guilherme submits "Entrar" with the right email and password THEN the system SHALL open `/` with a session
6. IF the email or password is wrong THEN the system SHALL stay on `/login`, keep the typed email and show `E-mail ou senha incorretos.`
7. WHEN a request without a session reaches `POST /api/updates` or `GET /api/updates/{id}` THEN the system SHALL answer `401` `{ "error": "unauthorized", "message": "Faça login para continuar." }`

### S2: Inventory on the dashboard (P1)

Every running container on init01 shows its installed version and whether the dashboard can update it.

**Acceptance Criteria**

8. WHEN the runner starts, every 6 hours, and after each finished update THEN the system SHALL replace the `container` rows with one row per running container, with `refreshed_at` set to that run
9. The system SHALL resolve `version` in this order and record which source won in `version_source`: a tag containing `<digits>.<digits>` (`tag`), image label `org.opencontainers.image.version` or `build_version` (`label`), container probe (`api`, `package`, `env`, `logs`, `commit`), ghcr tag pointing at the installed digest (`digest`)
   - `immich-server:v3.4.2` → `v3.4.2`/`tag`; `autobrr:latest` with label `v1.90.0` → `v1.90.0`/`label`; `uptime-kuma:2` → not a fixed tag, `tag_kind` `floating`; `bentopdf:latest` with an nginx base label → label ignored
10. The system SHALL set `tag_kind` to `fixed` when the tag contains `<digits>.<digits>` and is not `latest`, `develop`, `stable`, `sts`, `main`, `master`, `nightly` or `edge`; `local-build` when the image has no registry and no repo digest; otherwise `floating`
11. The system SHALL set `notes_repo` from the upstream map carried over from homelab-guardian first, else from the image label `org.opencontainers.image.source`, accepting only `owner/name` made of letters, digits, `_`, `-` and `.`, without `..`
    - "https://github.com/autobrr/autobrr.git" → `autobrr/autobrr`; "https://evil.example/x" → null; `a/../b` → null
12. The system SHALL set `updatable` false with `not_updatable_reason` `database` when the repo contains `postgres`, `pgvector`, `valkey`, `redis`, `vchord`, `couchdb` or `ferretdb`; `local-build` for local builds; `self` for containers of the dashboard's own compose project; `no_compose` when the container has no compose working-directory label; and true otherwise
    - `pgvector/pgvector:pg18` → `database`; `ghcr.io/ferretdb/postgres-documentdb` → `database`; `traefik:latest` → updatable; the `runner` container → `self`
13. WHEN Guilherme opens `/` THEN the system SHALL show the dashboard in `.specs/features/diun-dashboard/captures/dashboard.png`, with containers that are not updatable and have a pending notice listed under "Só aviso" with the subtitle `banco de dados ou build local — sem botão` and no button
14. The header SHALL read `Inventário atualizado há <n> min · <x> atualizações hoje`, where `<n>` counts from the newest `refreshed_at` and `<x>` counts today's `update_request` rows whose outcome is not `refused`, in the `America/Sao_Paulo` day
15. WHILE no container has a pending update THEN the system SHALL show `Tudo em dia` in place of the "Pendentes" card, together with the header line of criterion 14
16. WHILE the viewport is 390 px wide THEN the system SHALL show every pending row as a stacked card (name, versions, badge, summary, button) with no horizontal page scroll, the four counters in a two-column grid, and the confirmation dialog full-screen

### S3: Diun notice becomes a pending update (P1)

A Diun notice turns into a candidate version on the right container.

**Acceptance Criteria**

17. WHEN Diun POSTs to `/api/diun` with the right `X-Diun-Secret` THEN the system SHALL store an `update_event` with `status`, `image`, `digest`, `created` and answer `204`
18. IF `X-Diun-Secret` is missing or wrong THEN the system SHALL answer `401` and store nothing
19. WHEN a notice arrives whose (`image`, `digest`) is already stored THEN the system SHALL answer `204` and store no second row
20. The system SHALL match a notice to every `container` whose `repo` equals the notice image's repo, without registry prefix for Docker Hub and without `library/`
    - `docker.io/library/traefik:latest` → container with repo `traefik`; `ghcr.io/immich-app/immich-server:v3.5.0` → `immich_server`; `docker.io/library/nginx:alpine` with no such container → stored with `container_name` null
21. WHEN a notice for a floating-tag container carries a digest different from the installed one THEN the system SHALL make it that container's candidate, shown as `<installed version> → <newest release tag the analysis read>`, or `<installed version> → <tag>` while nothing was analysed (AD-006)
22. WHEN `new` notices arrive for a fixed-tag container THEN the system SHALL make the highest semver tag greater than the installed version its candidate, and mark older candidates `superseded_by` it
    - installed `v3.4.2`, notices `v3.4.3` and `v3.5.0` → candidate `v3.5.0`; notice `v3.4.1` → not a candidate; notice `v3.5.0-rc.1` → not a candidate
23. The "Pendentes" list SHALL order rows by days behind, largest first, where days behind is whole days since the `received_at` of the container's oldest non-superseded pending notice; ties by container name
24. The counters SHALL show: "Pendentes" = updatable containers with a candidate, with `<n> atualizáveis agora` = those without a `queued` or `running` request; "Breaking change" = candidates with verdict `breaking`, naming them; "Mais atrasado" = the largest days behind as `<n> dias` and its container; "Precisa de atenção" = containers whose latest outcome is `rolled_back`, `rollback_unhealthy`, `backup_failed` or `failed`
25. WHEN the container is recreated on the candidate version THEN the system SHALL drop that candidate from "Pendentes" on the next inventory run

### S4: Update from the dashboard (P1)

One click queues an update; the runner takes a backup, recreates the unit and puts the old version back if it fails.

**Acceptance Criteria**

26. WHEN Guilherme uses "Atualizar" on a row whose verdict is `safe` THEN the system SHALL `POST /api/updates` with the container name, answer `202`, and show the row with the badge `Atualizando` and the disabled button `Atualizando…`
27. IF the named container is unknown or not updatable THEN the system SHALL answer `422` `{ "error": "not_updatable", "message": "Este container não pode ser atualizado pelo dashboard." }` and queue nothing
28. IF a request for any container of the same unit is `queued` or `running` THEN the system SHALL answer `409` with that request in the body and queue nothing
29. The system SHALL NOT limit requests per day: the 11th request of a `America/Sao_Paulo` day is queued (`202`) like the first (user, after deploy: "vamos remover isso: Limite diário de atualizações atingido."); `refused` rows stored before the change still render in the history
30. The runner SHALL execute at most one request at a time, oldest `queued` first, and set `started_at` when it claims it
31. The runner SHALL take every parameter from Docker at execution time and only the container name from the request: the unit is the named container plus containers of the same compose project with the same `notes_repo`; containers whose network mode is `service:` or `container:` one of them are restarted with the unit
    - `immich_server` → unit `immich-server`, `immich-machine-learning`; `gluetun` → unit `gluetun`, restarts `qbittorrent`; `sonarr` → unit `sonarr` only, `radarr` untouched
32. WHEN the unit is fixed-tag THEN the runner SHALL copy the compose file to `<file>.diun-dashboard.bak` and change only the `image:` tag of the unit's services to the candidate, before pulling
33. IF the pull brings no new image for any service of the unit THEN the runner SHALL restore the compose file, leave the containers running and finish with outcome `no_update`
34. The runner SHALL stop the unit and archive its named volumes and the bind mounts inside the compose project directory to `/home/guilherme/diun-dashboard/backups/<container>-<YYYYmmdd-HHMMSS>.tar.gz`, mode `600`, keeping the 2 newest archives per container; bind mounts outside the project directory are not archived
    - `./config:/config` in `/home/guilherme/arr-stack` → archived; `/srv/media:/tv` → not archived
35. IF the archive would exceed 2048 MB or the backup fails THEN the runner SHALL restore the compose file, start the previous containers and finish with outcome `backup_failed` and the reason in `detail`
36. WHEN every container of the unit is `running`, not restarting, not `unhealthy` and stable for 20 s within 180 s THEN the runner SHALL finish with outcome `updated`, the backup path and the previous image ids in `previous`
37. IF the unit is not healthy within 180 s THEN the runner SHALL restore the compose file, retag the previous images, recreate the unit and finish with `rolled_back` when it is healthy again, or `rollback_unhealthy` when it is not
38. WHEN the runner starts and finds a request `running` with saved state THEN it SHALL restore the compose file, retag the previous images, recreate the unit and finish `rolled_back` with `detail` `A atualização foi interrompida (runner reiniciado); a versão anterior foi restaurada.` (or `rollback_unhealthy`); a `running` request with no saved state finishes `failed` / `interrupted`. The saved state (previous image ids and refs, compose dir, files, services, edited files) is written to `previous` before the first file edit (user, after deploy: "Caso tenha algo errado no meio do update, o docker precisa voltar a ativa")
39. WHEN a request finishes THEN the system SHALL show its outcome on the row within 3 s of the next poll: `updated` drops the row from "Pendentes"; `rolled_back` shows the badge `Rollback feito`, the detail with the backup file name and the button `Tentar de novo`
40. WHEN Guilherme uses `Tentar de novo` THEN the system SHALL queue the same container again under criteria 26-29, with the confirmation of criterion 44 when the verdict is not `safe`
41. WHEN Guilherme opens the tab "Histórico" THEN the system SHALL show `.specs/features/diun-dashboard/captures/history.png`: the newest 100 requests, newest first, with columns Quando, Serviço, Versão, Resultado, Pedido por, Detalhe and result labels `Atualizado`, `Rollback feito`, `Precisa de atenção` (`rollback_unhealthy`), `Backup falhou`, `Sem novidade`, `Recusado`, `Falhou`

### S5: Breaking-change verdict before updating (P1)

Each candidate shows whether its release notes break something, and a breaking or unknown verdict asks for one more confirmation.

**Acceptance Criteria**

42. WHEN a candidate has a known installed version and a `notes_repo` THEN the runner SHALL fetch that repo's GitHub releases with tag greater than the installed version and up to the candidate, skipping pre-releases, newest 20 at most, and send their notes to DeepSeek once per (`notes_repo`, `from_version`, `to_version`)
    - installed `v3.4.2`, candidate `v3.5.0`, releases `v3.4.3`, `v3.4.4`, `v3.5.0`, `v3.5.0-rc.1` → reads the three non-rc releases; same range requested again → no DeepSeek call
43. IF DeepSeek's `excerpt` is not a literal substring of the fetched notes THEN the system SHALL store verdict `unknown` with reason `unverified_excerpt`
44. WHEN Guilherme uses "Revisar e atualizar" on a `breaking` row THEN the system SHALL show the dialog in `.specs/features/diun-dashboard/captures/confirm-breaking.png`, with "Atualizar mesmo assim" disabled until `Li o trecho e já ajustei o que for preciso` is checked, and "Cancelar" closing it with nothing queued
45. WHEN Guilherme uses "Atualizar" on a row whose verdict is `unknown` or not yet analysed THEN the system SHALL show the same dialog with the badge `Inconclusivo` or `Analisando…` and, in place of the excerpt, the reason sentence of criterion 46
46. The system SHALL show for `unknown`: `Versão instalada desconhecida` (`no_range`), `Sem repositório de notas` (`no_notes_repo`), `Análise falhou, tentaremos de novo` (`fetch_failed`), `Análise inconclusiva` (`unverified_excerpt`), `Só há pre-releases novas (canal de testes)` (`prerelease_only`); and make no DeepSeek call for `no_range`, `no_notes_repo` or `prerelease_only`. A range with no newer release at all is a rebuild of the same app version and is `safe` with the summary `Mesma versão do app (<version>); só a imagem foi refeita.`, also without a DeepSeek call
47. IF GitHub or DeepSeek fails or takes longer than 60 s THEN the system SHALL store `unknown` with reason `fetch_failed` and retry it on the next inventory run
48. The system SHALL never refuse or delay an update because of a verdict; only the extra confirmation of criteria 44-45 differs
49. WHEN a request is confirmed from the dialog THEN the system SHALL store the shown analysis in `update_request.analysis_id`

### S6: Running on init01 (P2)

The dashboard runs on init01 next to Diun and replaces homelab-guardian.

**Acceptance Criteria**

50. The repository SHALL ship a compose file (compose.yaml) whose `web` service has no `/var/run/docker.sock` and no host bind mount, and whose `runner` service publishes no port (AD-001)
51. The repository SHALL ship the Diun configuration to add: a webhook notifier to "https://<host>/api/diun" with header `X-Diun-Secret`, keeping the Telegram notifier, and the labels `diun.watch_repo=true`, `diun.sort_tags=semver`, `diun.include_tags=^v?\d+\.\d+\.\d+$` for each fixed-tag updatable container
52. The README SHALL list the cutover in order: deploy with homelab-guardian still running; one floating-tag update end to end; switch off homelab-guardian's inventory and updater crons and Diun's script notifier; add the watch-repo labels and redeploy those stacks

### S7: Summary on Homepage (P2)

Homepage shows the dashboard's four counters as a widget, in the four-block layout of the NextDNS widget the user pointed at.

**Acceptance Criteria**

53. WHEN `GET /api/summary` is called with `X-Summary-Token` equal to `SUMMARY_TOKEN` THEN the system SHALL answer `200` with `pending`, `updatable_now`, `breaking`, `oldest_days`, `oldest_container` and `attention` computed exactly as the counters of criterion 24
    - 8 pending, 1 running, 1 breaking, oldest gluetun at 22 days, 1 rolled back → `{ "pending": 8, "updatable_now": 7, "breaking": 1, "oldest_days": 22, "oldest_container": "gluetun", "attention": 1 }`; nothing pending → `{ "pending": 0, "updatable_now": 0, "breaking": 0, "oldest_days": 0, "oldest_container": null, "attention": 0 }`
54. IF `X-Summary-Token` is missing or wrong and there is no session THEN the system SHALL answer `401` `{ "error": "unauthorized", "message": "Faça login para continuar." }`
55. IF `SUMMARY_TOKEN` is not set THEN the system SHALL answer `401` to every token request, so an empty header never matches
56. The token SHALL only read the summary: `POST /api/updates` and `GET /api/updates/{id}` with only `X-Summary-Token` answer `401` (AD-004)
57. The README SHALL carry the Homepage service entry: widget `type: customapi`, `url` to the web container on the internal Docker network, `headers` with `X-Summary-Token`, and mappings `pending` "Pendentes", `breaking` "Breaking", `oldest_days` "Dias de atraso", `attention` "Atenção", all `format: number`
58. IF a step fails after the unit was stopped THEN the runner SHALL restore the compose file, retag the previous images, recreate the unit and finish `rolled_back` with `detail` `Erro no meio da atualização (<error>); a versão anterior está rodando.` (or `rollback_unhealthy`)
59. The "Pendentes" card header SHALL show the button `Atualizar <n> seguras` (`segura` for 1) when <n> pending rows have a `safe` verdict, no request `queued` or `running` and no failed last request; the first click turns it into `Confirmar <n> atualizações` with `Cancelar`, the second queues each of those rows through `POST /api/updates` (user, after deploy: "quero um botao para aplicar todas doas as atualizacoes que estao verdes, sem breaking changes")
60. WHEN a unit has containers on its network (`network_mode: service:<x>` or `container:<id>`) THEN the runner SHALL recreate them (`up -d --no-deps --pull never --force-recreate`) after the update and after a rollback; a `restart` keeps the old namespace and fails
61. IF a row summary or history detail is longer than 3 lines THEN the page SHALL cut it at 3 lines, break inside long ids, and carry the full text in `title` (user, after deploy: "olha como um texto grande fica")

## Out of scope

| Excluded | Why |
| --- | --- |
| Agent or token access to updates | nobody uses homelab-guardian's request queue any more (AD-004) |
| Updating database images | a major database version is not undone by restoring an image (design doc, Boundary) |
| Hosts other than init01 | only init01 exists |
| Auto-update | the point is a human reading the analysis |
| Importing homelab-guardian's history | design doc, Migration step 5 |
| Second factor on login | single account behind Traefik (design doc, Auth open 1) |
| Notifying when an update finishes | Diun's Telegram notice stays; nothing asked for a second channel |
| Dark mode | the captures draw light mode only; tokens exist in Figma for later |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Phone width | the page works at 390 px with stacked rows | user answered "sim" to working on the phone | y |
| Account creation | seeded at deploy from env, sign-up refused | user: "pelo deploy" (AD-005) | y |
| DeepSeek model | `deepseek-chat`, overridable by `DEEPSEEK_MODEL` | cheapest general model; only a JSON classification is needed | n |
| Gluetun-style commit versions | verdict `unknown`, reason `no_range` | design doc, Release Analysis open 1 | n |
| Range over 20 releases | newest 20 read, the rest listed as not read | design doc, Release Analysis open 2 | n |
| Status refresh | poll `GET /api/updates/{id}` every 3 s while not `done` | design doc, Dashboard open 2 | n |
| History length | newest 100 requests, no pagination | one user; 10 updates a day at most | n |
| Health check | container state and Docker healthcheck only, no HTTP probe | without an allow list there is no per-service URL | n |
| How Homepage authenticates on `/api/summary` | read-only token in `X-Summary-Token`, from env `SUMMARY_TOKEN` | Homepage's customapi widget sends static headers and cannot hold a login session; the token cannot request updates | y |
| Homepage widget blocks | Pendentes, Breaking, Dias de atraso, Atenção | the dashboard's four counters, matching the four blocks of the reference | y |
| Day boundary for the header's count | `America/Sao_Paulo` | init01's timezone | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| dashboard.png: Immich first, before gluetun (22 days behind) | rows by days behind, ties by container name | y - AD-007 |
| history.png: a row requested by `agente` | only requests from the logged-in user | y - AD-004 |
| dashboard.png: subtitles `gluetun, qbittorrent`, `immich_server, immich_machine_learning`, `nextjs-app, job-server`, `planilha-db, estudo-livre-db-1` | `<container> · <project>` for one container, the unit's container names sorted for several | y - AD-008 |
| dashboard.png: Uptime Kuma `2.0.1 → 2.0.2` with `Lendo 1 release…` before its analysis | `2.0.1 → 2` and `Analisando as release notes…` until the analysis exists | y - AD-008 |
| dashboard.png: Streamystats `Atualizando: backup feito, aguardando health check (40 s)…` | one sentence for the whole run: `Atualizando: backup, recriação e health check em andamento…` | y - AD-008 |
| dashboard.png and history.png: backup names `qbittorrent-20261129-1432.tar.gz`, `sonarr-20261129-1105.tar.gz` | names with seconds, `<container>-<YYYYmmdd-HHMMSS>.tar.gz` (Landing door) | y - AD-008 |
| history.png: rollback detail `Health check falhou; versão anterior rodando.` | the plan's sentence `A nova imagem falhou no health check; a versão anterior está rodando. Backup: <file>` | y - AD-008 |
| dashboard.png: Só aviso `Postgres` grouping two databases, `f9cf3e1 → novo digest` | one row per database container, `<digest> → <tag>` | y - AD-008 |
| confirm-breaking.png: the dashboard behind the dialog | the dashboard with the rows above | y - AD-008 |

## Sources

- `.design/diun-dashboard.md` - binding - shape, key decisions, schema, migration
- Figma file "Diun Dashboard", https://www.figma.com/design/zTSX3nQPIJg9TyZflDcY92, exported 2026-11-29 - binding - the four screens below
- ![dashboard](captures/dashboard.png) - binding - "Pendentes" tab, counters, row states, "Só aviso"
- ![confirm-breaking](captures/confirm-breaking.png) - binding - confirmation dialog for a breaking change
- ![history](captures/history.png) - binding - "Histórico" tab
- ![login](captures/login.png) - binding - login screen
- NextDNS widget screenshot pasted by the user, 2026-11-29 - non-binding - user: "QUero consegue uma visualizacao assim no homepage" - informs the four-block layout of S7; Homepage renders it, nothing to build
- [Homepage customapi widget](https://github.com/gethomepage/homepage/blob/dev/docs/widgets/services/customapi.md) - `url`, `headers`, `mappings` with `format: number`, block display
- [Diun webhook notifier](https://github.com/crazy-max/diun/blob/master/docs/notif/webhook.md) - payload fields
- [Diun Docker provider labels](https://github.com/crazy-max/diun/blob/master/docs/providers/docker.md) - watch-repo labels
