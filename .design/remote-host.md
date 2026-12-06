# Remote host: Immich machine learning on pc-console

> Plan from this document. Each slice below carries its own shape - copy it, do not re-derive it.
> Status: confirmed by Guilherme, 2026-12-06 - build, the runner on init01 reaches pc-console over SSH; frame 6 of the Figma file still awaits validation.

## Situation

- Project: in steady use - the dashboard updates containers on init01; this is the first container outside it.
- Decision: committed by Guilherme, 2026-12-06, in this discovery (chose the SSH runner over a second runner on pc-console and over notice-only).
- In flight: copies the privilege split (only the runner holds credentials, the web side meets it through the database), the Diun webhook as the only source of "a newer version exists", and the runner's host interface as the seam. `.design/notes-security-rollback.md` is specified elsewhere and stays out, but its rollback and notes panel apply to remote rows unchanged.
- At stake: expensive - the SSH key gives the runner root-equivalent access (Docker) on pc-console, and a wrong tag edit silently swaps the GPU image for the CPU one. The rest is reverted in an afternoon.

## Problem

Absence. `immich_machine_learning` runs on pc-console (project `immich_remote_ml`, compose in `/home/guilherme/immich-ml`, image `ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda`, one NVIDIA GPU) and the dashboard cannot see it: the inventory reads only init01's Docker socket, and the Diun on init01 watches only that socket, so no notice for it exists at all. Guilherme updates it by hand over SSH, which is the habit this dashboard replaces for everything else. How many days it lags behind the Immich server on init01 is unmeasured - nothing records it. Immich needs the two on compatible versions, so a lagging ML is a real cost, not a preference.

## Success

- Worked if: by 2027-02-28 the ML on pc-console is never more than 14 days behind its newest release with the same variant, and every update of it was done from the dashboard.
- Going wrong: its row never shows a candidate, or a dashboard update leaves it on a tag without `-cuda` (GPU lost), or the row sits on "Offline" while pc-console is up.
- Review: 2027-02-28 - Guilherme, reading `update_request` for the host against the tags it ran.

## Boundary

In: a second host reached over SSH from the runner; its inventory, notices, update, backup and rollback; the tag variant as part of a container's version; an offline state.

Out:
- A runner on pc-console talking to the web side over HTTP - the database file cannot cross hosts and it would break the privilege split; it wins only with three or more hosts or if init01 could not reach pc-console, and neither holds (below).
- A unit that spans hosts (Immich server on init01 and ML on pc-console moved together, or in order) - they stay separate rows; the same release notes show on both.
- Managing the compose files of pc-console beyond the image tag - as on init01.
- Auto-update of the host when it comes back - an update waits for a click.

Unchanged: `.design/diun-dashboard.md`'s update flow, verdict and backup rules for init01; Diun on init01 and its Telegram notifier; the web container, which never learns an address or a key.

## Shape

The record stays `container`, now identified by host and name, and an `update_request` names a host and a container. The runner on init01 reaches each declared host over SSH and runs every effect there - Docker commands, the compose file read and edit, the backup, the archive pruning - through that host's own interface, never through its local disk. The door is the credential: one dedicated key, held by the runner only, which is root-equivalent on pc-console; swapping it for a per-host agent later costs a rewrite of how the runner reaches a host, not of the records. A runner on pc-console is the heavier version and wins only with three or more hosts.

## Key decisions

1. **Only the runner reaches a remote host, over SSH with a dedicated key it alone holds; hosts are declared in the runner's configuration, and a request names a host and a container, never an address, command or path.** This extends the first design's Key decision 1. The key is root-equivalent on that host because it can use Docker, so it is created for this purpose and authorized on pc-console only.
2. **A container is identified by host and name.** `init01` is the local host and the default, so every existing row and request keeps its meaning. The unit key a row is grouped and dismissed by includes the host.
3. **Every effect on a host goes through that host: Docker, compose, the compose file read and edit, the backup, the archive listing and pruning.** The runner today reads and edits compose files on its own disk using the path from the container's labels; on a remote host that path does not exist locally, the edit would be skipped, the pull would bring the same tag and the outcome would read `no_update`. Do not copy that, and a remote compose path is never opened locally. Archives stay on the host that made them.
4. **A tag's variant (`-cuda`) is part of what the container is: only tags with the same variant are candidates, and a tag edit keeps it.** Dropping it would replace the GPU image with the CPU one without any error. Variants are an explicit list, starting with `cuda`, so `-beta` and `-rc1` stay pre-releases. The release range read for the analysis uses the version without the variant.
5. **A host that does not answer keeps its rows as last known, marked offline, and takes no request.** The inventory of the other hosts is unaffected and the rows of an unreachable host are never deleted: the current inventory replaces every row, and copying that would empty pc-console from the list at every power cut. A request already running when the host drops ends as `rollback_unhealthy` and is never retried by itself.
6. **Notices for a remote host come from a Diun running on that host, posting to the same webhook with the same secret.** This extends the first design's Key decision 7. Diun on init01 cannot be pointed at another host's Docker: its documentation shows a local socket and TLS certificates for a TCP endpoint, and no SSH.
7. **Services of the same release on different hosts are separate rows, with no ordering between them.** Immich server and ML are not a unit; this is a deliberate limit, not a gap.

## Work

| Slice | Delivers | Status |
|---|---|---|
| [Tag Variant](#tag-variant) | `v3.4.2-cuda` parsed, compared and edited as a version with a variant | clear |
| [Inventory](#inventory) | containers of every declared host, with an offline state | open — 1 default taken |
| [Update Request](#update-request) | an update or rollback executed on the named host | open — 2 defaults taken |
| [Dashboard](#dashboard) | the host on the row and the offline mark | clear |

Order: Tag Variant → Inventory → Update Request → Dashboard.

Already handled by existing code: a candidate for a tag that is not a version stays hidden → the candidate rules; a dismissed version stays dismissed → as today; one request at a time per host and per unit → the claim and the busy refusal; verdict, notes panel, security mark and rollback on a remote row → `.design/notes-security-rollback.md`, unchanged.

Derivable from the repository, left to the plan: the shape of the hosts configuration - as the upstream map in `config/` does it; copy text in pt-BR; the `422` and `409` shapes - all as Update Request does them.

### Tag Variant

**Delivers** a version that carries a variant, so `v3.4.2-cuda` is compared with `v3.5.0-cuda` and never with `v3.5.0`. **Status: clear.** Key decision 4.

| State | What should happen |
|---|---|
| Installed tag with a listed variant | the version is the numbers, the variant is kept beside it; the row shows the full tag |
| Notice for a tag with the same variant, newer | candidate |
| Notice for a tag with another variant or none, newer | not a candidate |
| Tag edit on a fixed-tag unit | the new tag keeps the installed variant |
| Release range for the analysis | read with the version without the variant; the row's `from` and `to` still show the variant |
| Tag with an unlisted suffix (`-beta`, `-rc1`) | not a version, as today |

The Diun label `diun.include_tags` on a service with a variant admits that variant only (for the ML: `^v?\d+\.\d+\.\d+-cuda$`); `deploy/diun/fixed-tag-labels.yml` gets that example.

Alternatives considered: accepting any alphabetic suffix as a variant - wins if variants are many and unpredictable; `-beta` is also alphabetic, so the explicit list is safer.

### Inventory

**Delivers** `container` rows for every declared host and the reachability of each. **Status: open.** Key decisions 2 and 5.

| State | What should happen |
|---|---|
| Host answers | its rows replaced by the fresh ones; `host.reachable` true |
| Host does not answer | its rows left as they are; `host.reachable` false |
| One host fails, another answers | each handled alone; the failing one never blocks the others |
| Host answers again | rows replaced, reachable true, the offline mark goes away |
| "Já atualizei" | inventory of every host is requested, as today |
| Container name equal on two hosts | two rows, told apart by host |

Table `container`; `host` added and the key becomes (`host`, `name`). Table `host` is new. Table `update_request`: `host` added.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `container.host` | text | no | `host.name` | default `init01`; part of the key |
| `update_request.host` | text | no | `host.name` | default `init01` |
| `host.name` | text | no | | primary key; `init01` plus each name declared in the runner configuration |
| `host.reachable` | integer (boolean) | no | | written by the runner every inventory run |
| `host.checked_at` | timestamp | no | | last attempt, shown in the offline text |

Open, default taken:
1. A container row that vanished while its host was reachable - default: deleted, as today; only an unreachable host keeps its rows.

### Update Request

**Delivers** an update or a rollback run on the host the request names. **Status: open. This slice holds the door (Key decisions 1, 3, 5).**

| State | What should happen | Caller sees |
|---|---|---|
| Container on a reachable host | row `queued` with its host | `202` with the request |
| Host unknown or `reachable` false | nothing queued | `422` "O host não está respondendo." |
| Same host and name as another request in flight | nothing queued | `409` with the existing request |
| Host stops answering before the runner starts | `failed`, nothing touched | outcome "pc-console não respondeu" |
| Host drops during the update | `rollback_unhealthy`, no retry | "Precisa de atenção" |
| Compose file path not found on the host | `failed`, nothing touched | outcome with the path |
| Backup of a unit | written on the host that runs it, in that host's backup directory, with the same size limit | outcome with the file name |

`POST /api/updates` `{ "container": "<container.name>", "host": "<host.name>" }` → `202` as before; `host` omitted means `init01`. `POST /api/updates/{id}/rollback` is unchanged: the host is the update's.

```mermaid
sequenceDiagram
  participant W as Web
  participant DB as SQLite
  participant R as Runner
  participant H as Host (SSH)
  W->>DB: read container and host
  alt host unknown or not reachable
    W-->>W: 422 — nothing queued
  end
  W->>DB: insert update_request (queued, host)
  R->>DB: claim oldest queued → running
  R->>R: look up the host in its configuration
  R->>H: reach it
  alt no answer
    R->>DB: done / failed
  end
  R->>H: read unit, read and edit compose file, pull
  R->>H: stop · backup on the host · up · health check
  alt healthy
    R->>DB: refresh inventory of the host · done / updated
  else not healthy
    R->>H: restore previous image and tag · up
    R->>DB: done / rolled_back or rollback_unhealthy
  end
```

Alternatives considered: Docker's own remote endpoint (`DOCKER_HOST=ssh://...`) for every command - wins if compose files were also on init01; `docker compose` reads the file where the CLI runs, and here it lives on the other host.

Open, default taken:
1. The model-cache volume of the ML is a cache of several GB and a backup of it is pointless and can pass the 2 GB limit - default: a service can opt out of the backup with a label, set on the ML; without it the usual rule applies.
2. A request still `running` when the runner restarts, on a remote host - default: the existing recovery tries to restore it through the host; if the host is down the row ends `rollback_unhealthy`.

### Dashboard

**Delivers** the host on the row and the offline mark. **Status: clear.** Frame 6 awaits validation.

| State | What should happen |
|---|---|
| Container on a remote host | its host appears as a blue tag beside the container name; the rest of the row is as for init01 |
| Container on init01 | no tag, as today |
| Host offline | the row keeps its last state with a grey "Offline" mark and the text "<host> não respondeu desde <hora>. Mostrando o último estado conhecido." |
| Host offline | "Atualizar", "Já atualizei" and "Ignorar versão" disabled, with "Indisponível: host offline" |
| Host offline, row with a running request | as for the running state, with the offline mark added |
| Host back | the mark goes away on the next inventory run |

## Migration

The product is in use, one database file shared by web and runner.

1. Done, 2026-12-06: a dedicated key (`~/.ssh/diun-dashboard-runner` on init01, with its own `diun-dashboard-known_hosts`) is authorized on pc-console, restricted to connections from init01's Tailscale address and without forwarding. From init01 it reaches Docker and reads and writes `/home/guilherme/immich-ml/docker-compose.yml`. The runner already mounts `/home/guilherme`, so it sees the key at the same path.
2. The schema bootstrap only creates missing tables. `host` is a new table; `container` changes its key, and since its rows are rebuilt by every inventory run it is recreated, not migrated; `update_request.host` is added in place with the default `init01`.
3. Deploy the runner before the web side: an old runner would ignore the host of a queued request and run it against init01.
4. Run a Diun on pc-console with the same webhook secret and `watchByDefault` off, and put the variant-aware `include_tags` label on the ML.
5. Declare pc-console in the runner configuration and confirm the first inventory shows `immich_machine_learning` before any update.

## Sources

- `.design/diun-dashboard.md` - Key decisions 1, 2 and 7 and the slices this one extends.
- `.design/notes-security-rollback.md` - rollback, notes panel and security mark that remote rows inherit.
- [Diun Docker provider](https://github.com/crazy-max/diun/blob/master/docs/providers/docker.md) - `endpoint` and `tlsCertsPath`; no SSH endpoint documented.
- Figma "Diun Dashboard — Notas e Rollback" (https://www.figma.com/design/8nBtwb7XWYkDFY0yb8DKAG) - frame 6.
