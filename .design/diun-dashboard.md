# Diun Dashboard

> Plan from this document. Each slice below carries its own shape - copy it, do not re-derive it.
> Status: confirmed by Guilherme, 2026-11-29 - build, own design (PatchPanda considered and declined).

## Situation

- Project: in active construction - this repository is empty; the backend it replaces (homelab-guardian, on init01) is in use since 2026-11-07.
- Decision: committed by Guilherme, 2026-11-29, in this discovery.
- In flight: copies homelab-guardian's behaviour - inventory and version resolution, backup before update, health check with rollback, the daily limit, "the caller only names a service" - and the stack of estudo-livre (Next.js, Better Auth, Drizzle, image on ghcr, deployed through Komodo). Diun stays the source of update notices; the Telegram notifier stays as it is.
- At stake: expensive - the runner recreates containers holding personal data (Immich, OpenCloud, Papra), and the web side is exposed through Traefik, so a mistake in privilege placement is root on init01.

## Problem

Absence. Guilherme gets Diun notices on Telegram and updates by SSH, but before each update has to open the GitHub releases of the app to see whether something breaks, so updates get **postponed** instead of done. 95 Diun events piled up between 2026-11-07 and 2026-11-29 (87 `update`, 8 `new`; gluetun alone 13) - read from homelab-guardian's event log. The apps where a breaking change hurts most (Immich, OpenCloud, Komodo) use fixed tags, and today nothing tells him a newer tag exists: Diun watches only the running tag.

## Success

- Worked if: no updatable container is more than 14 days behind its newest release, by 2027-01-31.
- Going wrong: in the first week, updates still start with opening GitHub, or a `breaking` mark turns out wrong more than once.
- Review: 2027-01-31 - Guilherme, reading `update_request` history against `update_event`.

## Boundary

In: inventory of running containers on init01; Diun notices by webhook; release notes analysis by DeepSeek; updating from the UI for every updatable container, floating tags (pull) and fixed tags (tag edit in the compose file); login.

Out: other hosts - only init01 exists. Database images (postgres, pgvector, valkey, redis, vchord, couchdb) as updatable - a major version of a database is not undone by restoring an image; they show notices only. The dashboard's own containers - the runner cannot recreate itself mid-update. Auto-update - the point is a human reading the analysis. Local-build images (securo, planner) - no registry, no notes.

Unchanged: Diun keeps running as its own stack and keeps its Telegram notifier; Komodo keeps deploying its own stacks; the backup chain (Backrest, db-dumps) is untouched. homelab-guardian's backups directory is kept, its crons are switched off at cutover.

## Prior art

- Review-first update managers (PatchPanda, ShipLog) converge on: release notes between installed and candidate version, a risk mark, update as `pull` + `up -d` with history - we take it.
- The failure they report: Watchtower-style blind pulls break stacks on major releases - Key decisions 3 and 5 exist for this.
- They poll registries and GitHub themselves; we do not - Diun already does it here (Key decision 7).

## Shape

The record is a container's pending update: installed version, candidate version, and an analysis of the release notes between them. The operation is an update request - the web side records it, a separate runner with the docker socket executes it with backup, health check and rollback. The door is the privilege split between web and runner; merging them later is cheap, splitting them after an exposed single process is compromised is not.

A single container with the socket wins only if the dashboard is reachable from the LAN alone - it is going behind Traefik, so it does not.

## Key decisions

1. **Only the runner touches Docker or the filesystem; the web side has no socket and no host mounts, and the two meet only in the database.** The runner accepts nothing but a container name from `update_request`; every other parameter (project directory, compose services, what to back up) it derives from Docker's own labels and mounts at execution time, never from the request. An authenticated caller can choose *which* container updates, never *how*. There is no allow list: every container is updatable except database images, local builds and the dashboard itself.
2. **An update moves an update unit, and backs up only what lives with the stack.** The unit is the named container plus the containers of the same compose project that share its `notes_repo` (Immich server and machine learning move together); containers attached to its network namespace are restarted with it. The backup takes the unit's named volumes and the bind mounts inside the compose project directory; bind mounts outside it (media libraries, photo uploads) are never backed up, and a backup over the size limit refuses the update instead of shrinking it. Do not copy homelab-guardian's per-service path lists - they were the allow list.
3. **The AI marks, it never decides.** The analysis verdict is `breaking`, `safe` or `unknown`; `breaking` and `unknown` make the UI ask for one more confirmation showing the excerpt, and nothing is ever refused because of a verdict. The excerpt must be a literal substring of the fetched notes, otherwise the verdict is stored as `unknown` - release notes are untrusted input to the model.
4. **An analysis belongs to (`notes_repo`, `from_version`, `to_version`) and is computed once.** Without a known installed version there is no range, and the verdict is `unknown` with that reason, never a guess from the latest release alone.
5. **A fixed-tag update edits only the image tag of the unit's services, and either the new tag ends healthy or the previous compose file and image are back.** The compose file is copied before the edit and restored on rollback; the floating-tag path is homelab-guardian's (pull the same reference, retag the old image on rollback).
6. **One update runs at a time on the host, at most 10 count per day, and a service with a request `queued` or `running` refuses a second one.** Refusals are recorded like outcomes, as homelab-guardian does.
7. **Diun is the only source of "a newer version exists"; the dashboard never polls registries for new versions.** Fixed-tag containers get Diun's watch-repo labels with a semver include filter; registry calls in the runner are limited to resolving the installed version.
8. **Web and runner share one SQLite file in a volume; there is no Postgres.** Single user, single host; Backrest already backs up the volume path.

## Work

| Slice | Delivers | Status |
|---|---|---|
| [Inventory](#inventory) | `container` rows with installed version, tag kind, notes repo, updatable flag | clear |
| [Update Event](#update-event) | Diun webhook stored as `update_event`, candidate version per container | clear |
| [Release Analysis](#release-analysis) | `release_analysis` with verdict and excerpt for each candidate | open — 3 defaults taken |
| [Update Request](#update-request) | queued request executed by the runner with backup, health check, rollback | clear |
| [Auth](#auth) | single-user login for the UI, account created at deploy | open — 1 default taken |
| [Dashboard](#dashboard) | the screen: pending updates, verdict, update button, history | open — 2 defaults taken |

Order: Auth → Inventory → Update Event → Update Request → Release Analysis → Dashboard.

Already handled by existing code: Telegram notice on a new image → Diun's own notifier; database dumps before anything → db-dumps cron and Backrest.

Derivable from the repository, left to the plan: project layout, Drizzle schema style, Better Auth setup, Dockerfile and ghcr publishing - all as estudo-livre does them. Version resolution order (tag, image label, probe, ghcr digest lookup), database-image name list, health-check timings and backup excludes - all as homelab-guardian does them. Daily limit (10) and backup size limit (2 GB) are runner settings, not per-container data.

### Inventory

**Delivers** one row per running container, refreshed every 6 hours and after each update. **Status: clear.**

| State | What should happen | Caller sees |
|---|---|---|
| Image tag is a version (`v3.4.2`) | `tag_kind` `fixed`, version from the tag | version shown as is |
| Floating tag with a version label | `tag_kind` `floating`, version from the label | version, source `label` |
| Floating tag, no label, no probe | version null | "versão desconhecida" |
| Local build (no registry) | `tag_kind` `local-build`, `not_updatable_reason` `local-build` | listed, no actions |
| Database image | `updatable` false, `not_updatable_reason` `database` | notices only, no button |
| The dashboard's own containers | `updatable` false, `not_updatable_reason` `self` | notices only, no button |
| Container disappeared since last run | row deleted | gone from the list |

Table `container`; no existing table changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `name` | text | no | | primary key, docker container name |
| `image` | text | no | | reference as in the compose file |
| `repo` | text | no | | without registry prefix for Docker Hub |
| `tag` | text | no | | |
| `tag_kind` | text | no | | `fixed` \| `floating` \| `local-build` |
| `version` | text | yes | | installed version |
| `version_source` | text | yes | | `tag` \| `label` \| `api` \| `package` \| `env` \| `logs` \| `commit` \| `digest` |
| `digest` | text | yes | | |
| `notes_repo` | text | yes | | `owner/name` on GitHub, validated |
| `project` | text | yes | | compose project |
| `compose_service` | text | yes | | compose service name |
| `project_dir` | text | yes | | compose working directory, from Docker labels |
| `updatable` | boolean | no | | |
| `not_updatable_reason` | text | yes | | `database` \| `local-build` \| `self` \| `no_compose` |
| `refreshed_at` | timestamp | no | | written by runner |

### Update Event

**Delivers** each Diun notice as a row, and the candidate version a container would move to. **Status: clear.**

| State | What should happen | Caller sees |
|---|---|---|
| Floating tag, digest changed (`update`) | stored; candidate is "same tag, new digest", version resolved after pull | `204` |
| Fixed tag, newer semver tag seen (`new`) | stored; candidate is the highest newer tag for that repo | `204` |
| `new` for a tag older than or equal to installed | stored, not a candidate | `204` |
| Same image and digest already stored | not stored again | `204` |
| Missing or wrong secret header | nothing stored | `401` |
| Image matches no running container | stored, no candidate | `204` |

`POST /api/diun` Diun webhook JSON (`status`, `image`, `digest`, `created`, `platform`, `metadata`) → `204`

Diun configuration changes on init01: webhook notifier to `/api/diun` with the secret header, in addition to Telegram; fixed-tag updatable containers get watch-repo, semver sort and a semver include label (Key decision 7). homelab-guardian's script notifier is removed at cutover.

Table `update_event`; no existing table changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `id` | integer | no | | primary key |
| `received_at` | timestamp | no | | |
| `status` | text | no | | `new` \| `update` |
| `image` | text | no | | |
| `digest` | text | no | | unique with `image` |
| `created` | timestamp | yes | | image creation time from Diun |
| `container_name` | text | yes | `container.name` | matched by repo; null if no match |
| `candidate_version` | text | yes | | tag for fixed, null until resolved for floating |
| `superseded_by` | integer | yes | `update_event.id` | a newer candidate for the same container |

Alternatives considered: keep Diun's script notifier writing a file the runner tails - wins if the web side should not receive anything from the host; the webhook is simpler and authenticated.

### Release Analysis

**Delivers** a verdict on whether the releases between installed and candidate version contain breaking changes. **Status: open.**

| State | What should happen | Caller sees |
|---|---|---|
| Known range, notes found | DeepSeek reads every release in the range; verdict and excerpt stored | `breaking` or `safe`, excerpt, link to the releases |
| Excerpt not literally in the notes | verdict stored as `unknown` | "análise inconclusiva" |
| Installed version unknown | no model call; `unknown`, reason `no_range` | "versão instalada desconhecida" |
| No `notes_repo` | no model call; `unknown`, reason `no_notes_repo` | "sem repositório de notas" |
| GitHub or DeepSeek fails | `unknown`, reason `fetch_failed`; retried on the next inventory run | "análise falhou, tentaremos de novo" |
| Range already analysed | no model call; existing row reused | same verdict |

Table `release_analysis`; no existing table changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `id` | integer | no | | primary key |
| `notes_repo` | text | yes | | unique with `from_version`, `to_version` |
| `from_version` | text | yes | | |
| `to_version` | text | no | | |
| `verdict` | text | no | | `breaking` \| `safe` \| `unknown` |
| `reason` | text | yes | | `no_range` \| `no_notes_repo` \| `fetch_failed` \| `unverified_excerpt` when `unknown` |
| `excerpt` | text | yes | | literal quote from the notes |
| `summary` | text | yes | | two or three lines in Portuguese |
| `releases` | text | yes | | JSON list of tags read |
| `model` | text | yes | | DeepSeek model id used |
| `analysed_at` | timestamp | no | | written by runner |

Open, default taken:
1. Floating tags whose version comes only from a commit (gluetun) - default: `unknown`, reason `no_range`; revisit if gluetun stays the most postponed.
2. Range larger than what fits one call - default: newest 20 releases, older ones listed as not read.
3. Pre-releases inside the range - default: skipped.

### Update Request

**Delivers** an update executed on the host from a service key, with the same guarantees homelab-guardian gives today plus the fixed-tag path. **Status: clear. This slice holds the door (Key decisions 1, 5, 6).**

| State | What should happen | Caller sees |
|---|---|---|
| Updatable, nothing queued for its unit | row `queued` | `202` with the request |
| Not updatable or unknown container | nothing queued | `422` "Este container não pode ser atualizado pelo dashboard." |
| Its unit already `queued` or `running` | nothing queued | `409` with the existing request |
| Daily limit reached | row `refused` | `429` "Limite diário de atualizações atingido." |
| Floating, pull brings nothing new | `no_update` | outcome in history |
| Backup over the size limit or fails | old containers started again, `backup_failed` | outcome with detail |
| New image healthy | `updated`, previous image ids and backup path kept | outcome in history |
| New image unhealthy, rollback healthy | `rolled_back` | outcome, "a versão anterior está rodando" |
| Rollback also unhealthy | `rollback_unhealthy` | outcome, highlighted as needing attention |
| Runner restarted while `running` | row marked `failed` with detail `interrupted` on runner start | outcome in history |

`POST /api/updates` `{ "container": "<container.name>" }` → `202` `{ "id", "container", "status", "requested_at" }`
`GET /api/updates/{id}` → `200` `{ "id", "container", "status", "outcome", "detail", "backup", "finished_at" }`

Table `update_request`; no existing table changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `id` | integer | no | | primary key |
| `container` | text | no | `container.name` | the named container |
| `unit` | text | yes | | JSON list of compose services moved, written by runner |
| `requested_by` | text | no | | email of the session user |
| `target_version` | text | yes | | candidate tag for fixed; null for floating |
| `analysis_id` | integer | yes | `release_analysis.id` | the verdict shown when confirmed |
| `status` | text | no | | `queued` \| `running` \| `done` \| `refused` |
| `outcome` | text | yes | | `updated` \| `no_update` \| `backup_failed` \| `rolled_back` \| `rollback_unhealthy` \| `failed` \| `refused` |
| `detail` | text | yes | | up to 300 chars |
| `backup` | text | yes | | archive path on the host |
| `previous` | text | yes | | JSON of image ids and, for fixed, the previous tag |
| `requested_at` | timestamp | no | | |
| `started_at` | timestamp | yes | | |
| `finished_at` | timestamp | yes | | |

```mermaid
sequenceDiagram
  participant W as Web
  participant DB as SQLite
  participant R as Runner
  participant D as Docker / compose
  W->>DB: insert update_request (queued)
  Note over W,DB: refused before insert: not updatable (422), unit already queued (409)
  R->>DB: claim oldest queued → running (one at a time)
  alt daily limit reached
    R->>DB: done / refused
  end
  R->>D: resolve unit from labels · snapshot image ids (and copy compose file if fixed)
  R->>D: fixed: edit tag · pull · floating: pull
  alt nothing new
    R->>DB: done / no_update
  end
  R->>D: stop · backup volumes/paths
  alt backup fails
    R->>D: restore compose file · start old
    R->>DB: done / backup_failed
  end
  R->>D: up new · health check
  alt healthy
    R->>DB: done / updated
  else unhealthy
    R->>D: restore compose file · retag old image · up
    R->>DB: done / rolled_back or rollback_unhealthy
  end
```

```mermaid
stateDiagram-v2
  [*] --> queued: web
  [*] --> refused: web (daily limit)
  queued --> running: runner claims
  running --> done: runner, with outcome
  running --> done: runner start, outcome failed (interrupted)
  done --> [*]
  refused --> [*]
```

Alternatives considered: keep homelab-guardian's file queue under `requests/` - nobody writes to it any more, and the table gives the UI status for free.

### Auth

**Delivers** login for the UI; the only account is created at deploy from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. **Status: open.**

| State | What should happen | Caller sees |
|---|---|---|
| No session on a page | redirect to login | login screen |
| No session on `/api/updates` | nothing done | `401` |
| Any sign-up attempt | refused | `403` |

There is no agent access: nothing uses homelab-guardian's request queue any more (Guilherme, 2026-11-29). `/api/diun` uses its own secret (Update Event).

Open, default taken:
1. Second factor - default: none; Traefik is the only exposure and the account is single-user. Revisit if the subdomain is published beyond Guilherme's devices.

### Dashboard

**Delivers** one screen to see what is pending, read the verdict and update. **Status: open.**

| State | What should happen | Caller sees |
|---|---|---|
| Nothing pending | empty state with last inventory time | "Tudo em dia" |
| Pending, verdict `safe` | update with one click | green mark, summary |
| Pending, verdict `breaking` or `unknown` | update after a confirmation that shows the excerpt and the link (Key decision 3) | red or grey mark, excerpt |
| Pending, analysis not run yet | update allowed with the `unknown` confirmation | "analisando…" |
| Not updatable (database, local-build, self) | no button, listed under "Só aviso" | notice, version and reason |
| Request running | button disabled, live status | "atualizando…" |
| Last outcome `rolled_back` or `rollback_unhealthy` | stays visible on the service until the next `updated` | detail and backup path |

Open, default taken:
1. Layout - default: a single list ordered by pending first, then by days behind; history in a second tab.
2. Status refresh - default: polling `GET /api/updates/{id}` every 3 seconds while a request is not `done`.

## Migration

homelab-guardian is in use, so cutover is ordered:

1. Deploy web and runner on init01 with the upstream map copied from homelab-guardian's configuration, homelab-guardian still running.
2. Verify one floating-tag update end to end from the dashboard.
3. Switch off homelab-guardian's inventory and updater crons and remove Diun's script notifier; add the webhook notifier.
4. Add watch-repo labels to the fixed-tag updatable stacks and redeploy them; Diun's first-check notification stays off, so no flood.
5. Existing history in homelab-guardian's results log is not imported; its backups directory stays where it is.

## Sources

- [Diun webhook notifier](https://github.com/crazy-max/diun/blob/master/docs/notif/webhook.md) - payload has image, digest, status and container metadata, no versions or source repo.
- [Diun Docker provider labels](https://github.com/crazy-max/diun/blob/master/docs/providers/docker.md) - `diun.watch_repo`, `diun.sort_tags`, `diun.include_tags` per container.
- [PatchPanda](https://github.com/dkorecko/PatchPanda) - review-first compose updater; considered and declined.
- [ShipLog](https://github.com/junkerderprovinz/shiplog) - release-notes risk badge pattern; Unraid only.
