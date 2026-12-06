# Notes panel, security mark, rollback and remote host

**Approved**: 2026-12-06 - user: "Aprovaco, implemente"

> Build this with **tlc-implement**. Every criterion becomes a check with a proof; nothing under
> the open questions is settled while building.

## Problem

Guilherme updates from the dashboard on init01, and four things still send him elsewhere. The row
shows two or three lines of the release notes; the rest is on GitHub, and the confirmation dialog
that links to it appears only for `breaking` and `unknown`. A release that fixes a vulnerability
looks like any other row, in a list where updates are postponed (95 Diun events in three weeks,
read from homelab-guardian's log); how many carried a security fix was never extracted, so that
number is unmeasured, not small. When an update starts healthy and turns out wrong a day later, the
runner cannot undo it - it rolls back only when the health check fails - so the substitute is SSH:
retag the old image, edit the compose file, recreate the unit. And `immich_machine_learning` runs on
pc-console (compose in `/home/guilherme/immich-ml`, image `ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda`,
one NVIDIA GPU), where the dashboard cannot see it and no Diun notice reaches it; he updates it by
hand, and Immich needs it on a version compatible with the server.

When this ships, he opens a row to read the notes without leaving the page, sees which updates fix
security problems and the sentence that says so, undoes the last update of a service from the
history with one confirmation, and sees and updates the Immich ML on pc-console from the same list.

## Shape

This reuses the release analysis (literal excerpt, one analysis per range), the update request
queue with its one-at-a-time claim, the runner's rollback of a failed update, and the runner's
`Host` interface as the seam for acting on another machine, instead of building a second queue or a
second runner. The rules that change what the user sees - which rollbacks are offered, which
candidate a tagged variant has, which rows are offline, what the counters count - run in plain
TypeScript modules with no Docker, SSH or HTTP inside, so vitest reaches them with fixtures.

1. Diun on pc-console POSTs a notice -> `DiunWebhookRoute` (exists) - same secret, persists `UpdateEvent`; `CandidateRules` (exists) matches it only to a container of the same tag variant (door 6)
2. `Inventory` (exists, runner) - every 6 h and on request reads init01 through the local socket and each host of `config/hosts.json` through `HostRegistry` (door 4); replaces the rows of a host that answered, keeps those of one that did not, writes `Host` and `rollback_ready` (door 1)
3. `HostRegistry` (door 4) - builds one `Host` per declared host and probes each remote one every 5 minutes; a first answer after silence triggers that host's inventory
4. `ReleaseAnalyzer` (exists, runner) - asks the model also for `security_excerpt`, keeps it only if it is literally in the notes, re-reads pending analyses that predate it (door 3)
5. user opens `/` -> `DashboardPage` (exists) - renders the host tag, the offline mark, the security mark and the notes panel; lists a unit while its rollback runs
6. user opens `/historico` and confirms the dialog -> `RollbackRoute` (door 2) - refuses or inserts `UpdateRequest` of kind `rollback` naming the update it undoes (door 1)
7. `UpdateRunner` (exists) - claims one request, resolves the `Host` of its container, and for a rollback puts the previous images and tag back and recreates the unit with no backup; every file, Docker and backup effect goes through that `Host` (door 4, door 5)
8. out: `DashboardPage` polls `GET /api/updates/{id}` until `done`; `HistoryPage` (exists) shows the outcome, `Revertido` for a rollback

```mermaid
sequenceDiagram
    participant U as user
    participant P as DashboardPage / HistoryPage
    participant R as RollbackRoute
    participant DB as SQLite
    participant X as UpdateRunner
    participant H as HostRegistry
    participant M as Host (SSH or local)
    participant D as DiunWebhookRoute
    participant C as CandidateRules
    participant I as Inventory
    participant A as ReleaseAnalyzer
    D->>DB: 1. persist UpdateEvent from a Diun notice
    C->>DB: 1. match notice to a container of the same tag variant
    I->>H: 2. read each host
    A->>DB: 4. analysis with security_excerpt
    X->>H: 3. probe remote hosts every 5 min
    H->>DB: 2. Host reachable, rollback_ready, Container rows
    U->>P: 5. open / or /historico
    P->>DB: read rows, marks, host state
    U->>P: confirm rollback
    P->>R: 6. POST /api/updates/{id}/rollback
    R->>DB: insert UpdateRequest (kind rollback, queued)
    X->>DB: 7. claim oldest queued
    X->>H: resolve Host of the container
    X->>M: read unit, check previous images, set tag back, recreate, health check
    X->>DB: outcome (reverted | rollback_unhealthy | failed)
    P->>R: 8. poll GET /api/updates/{id} until done
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a container is identified by host and name, and the unit key includes the host (who branches on it today: `CandidateRules`, `Inventory`, `UpdatesRoute`, dismissal); a tag's variant is part of its version (who branches: `CandidateRules`, `ReleaseAnalyzer`, the tag edit in `UpdateRunner`); `rolled_back` still means an automatic rollback, the new `reverted` means a manual one |
| stored data | `container` is recreated (its rows are derived and rebuilt by the next inventory); `update_request` and `release_analysis` get new columns in place with defaults, because the schema bootstrap only creates missing tables; existing `updated` requests need no backfill, the runner sets their `rollback_ready` on its first inventory; pending analyses are read again once |
| readers | `GET /api/summary` (`updatable_now` stops counting rows of an unreachable host); "Atualizar seguras" (skips them); dismissal (keyed by the unit key with host); "Histórico" (host tag, `Revertido`) |
| host files | the runner edits the `image:` tag of compose files on pc-console through SSH, with the same one-way rules as init01 (diun-dashboard plan, door 3) |

```mermaid
erDiagram
    Host ||--o{ Container : "runs"
    Container ||--o{ UpdateRequest : "named in"
    UpdateRequest ||--o| UpdateRequest : "undone by"
    ReleaseAnalysis ||--o{ UpdateRequest : "shown when confirmed"
    Container ||--o{ UpdateEvent : "matched by repo and variant"
```

New: `Host`, and the relations `Host`-`Container` and `UpdateRequest`-`UpdateRequest`. One-way
constraints: `Container` unique on (`host`, `name`); `UpdateRequest.rollback_of` names an `updated`
request and at most one `reverted` request names the same one (door 1).

```mermaid
stateDiagram-v2
    [*] --> reachable : first inventory answers
    reachable --> offline : a probe or an inventory gets no answer
    offline --> reachable : a probe answers, inventory of that host runs
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/updates/{id}/rollback` | - | `{ "id", "container", "status", "requested_at" }` | `202`, `404`, `409`, `422`, `401` | the logged-in user; no session gets `401` |
| `POST /api/updates` | `{ "container": "<name>", "host": "<host>" }`, `host` optional, default `init01` | as today | `202`, `409`, `422`, `401` | the logged-in user; no session gets `401` |

`{id}` is the `updated` request to undo. `422` carries `not_rollbackable`, `image_gone` or
`host_unreachable`. Every error body keeps `{ "error": "<code>", "message": "<pt-BR sentence>" }`.
`GET /api/updates/{id}` and `GET /api/summary` keep their shape.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. SQLite columns and values shared by web and runner | `release_analysis.security` integer (boolean) null (null = not asked yet) and `release_analysis.security_excerpt` text null; `update_request.kind` text not null default `update` (`update` \| `rollback`), `update_request.rollback_of` integer null, `update_request.rollback_ready` integer (boolean) null, `update_request.host` text not null default `init01`; `container.host` text not null, key (`host`, `name`); table `host` (`name` text primary key, `reachable` integer not null, `checked_at` timestamp not null); new outcome value `reverted` | a separate rollback table - the unit lock, the queue and the history all read one table |
| 2. Rollback contract | `POST /api/updates/{id}/rollback`, no body, `{id}` the `updated` request to undo; the host and everything else come from that request's record, never from the caller (AD-009) | a body naming container and version - the caller would choose how, against AD-001 |
| 3. Model answer gains a field | `{ "verdict", "excerpt", "summary", "security_excerpt" }`; the mark counts only if `security_excerpt` is a literal substring of the notes read | a boolean `security` - cannot be checked against the notes, and an invented mark teaches him to ignore the mark |
| 4. How the runner reaches another machine | `config/hosts.json` as `{ "<host>": { "address": "100.83.47.57", "user": "guilherme", "key": "/home/guilherme/.ssh/diun-dashboard-runner" } }`, host keys pinned in `/home/guilherme/.ssh/diun-dashboard-known_hosts`; only the runner reads it, the web side never sees an address or a key (AD-010) | `DOCKER_HOST=ssh://` for every command - `docker compose` reads the compose file where the CLI runs, and it lives on the other host |
| 5. Backup opt-out in users' compose files | label `diun-dashboard.backup=false` on any service of the unit skips the backup of that unit (AD-011) | raising the global 2 GB limit - every service would pay for one cache volume |
| 6. Tag variant list | `config/variants.json` = `["cuda"]`; a tag is a version plus an optional `-<variant>` from that list, `-beta` and `-rc1` stay pre-releases | any alphabetic suffix - `-beta` would become a variant |

- Added in the build: the unit key of an `init01` row stays as it is today (`<project>/<notes_repo>` or the name), so existing dismissals keep hiding their rows; the key of a remote row is prefixed with `<host>:`
- Nothing else in this change is hard to reverse

## Criteria

### S1: A security mark on an update that fixes one (P1)

A row whose release notes cite a security fix shows it, with the sentence.

**Acceptance Criteria**

1. WHEN the analyzer reads notes for a pending row and the model answers a `security_excerpt` that is a literal substring of those notes THEN the system SHALL store `security` true and that sentence in `security_excerpt`
   - notes contain "Fixes CVE-2026-1182: TLS certificate verification could be skipped on reconnect." and the model cites it → true and stored; the model cites the same sentence with one word changed → `security` false, `security_excerpt` null; the model answers an empty `security_excerpt` → false
2. IF the notes were read and the model cites no security sentence THEN the system SHALL store `security` false and `security_excerpt` null
3. IF no notes were read (reasons `no_notes_repo`, `no_range`, `prerelease_only`, `fetch_failed`) THEN the system SHALL leave `security` null and SHALL NOT read that analysis again for it
4. WHEN the analyzer runs and a pending row's analysis has `security` null and has read releases THEN the system SHALL read its notes again once and set `security`
   - pending, `security` null, `releases` `["v1.119.0"]` → asked once, then false or true; a second pass → not asked; no longer pending → untouched
5. The system SHALL store `verdict` and `security` independently
   - `breaking` with security true; `safe` with security true; `safe` with security false
6. WHEN Guilherme opens `/` and a pending row's analysis has `security` true THEN the system SHALL show the `Segurança` mark beside the verdict, as in `.specs/features/notes-rollback-remote-host/captures/security-mark.png`
7. IF `security` is null or false THEN the system SHALL show no `Segurança` mark

### S2: A notes panel on the row (P1)

Opening a row shows what the analysis already holds, with no new call.

**Acceptance Criteria**

8. WHEN Guilherme clicks a row outside its buttons, or its chevron, THEN the system SHALL open the panel in place with "Resumo da análise", the security box "Correção de segurança · <to> · release notes" when there is one, the breaking box "Trecho de <to> · release notes" when there is one, "Releases lidas" and "Notas completas", as in `.specs/features/notes-rollback-remote-host/captures/notes-panel.png` and `.specs/features/notes-rollback-remote-host/captures/security-mark.png`; WHEN he clicks again THEN the panel closes
   - security box above the breaking box when both exist
9. WHEN Guilherme clicks "Atualizar", "Já atualizei" or "Ignorar versão" THEN the system SHALL run that action and SHALL NOT open or close the panel
10. IF the analysis has no summary (only pre-releases, no notes repo, no range, fetch failed, not analysed yet) THEN the system SHALL open the panel with the reason, "Releases lidas" `nenhuma` and the link when there is one
    - `prerelease_only` → "Sem resumo: nenhuma release estável nova foi lida. As novidades são só pre-releases, que a análise ignora. Abra as notas no GitHub antes de atualizar."; any other reason → "Sem resumo: " followed by its text in the analysis reasons; not analysed → "Analisando as release notes…"
11. WHEN focus is on the chevron and Guilherme presses Enter or Space THEN the system SHALL toggle the panel, and the chevron SHALL expose `aria-expanded`
12. WHILE an update is `queued` or `running` for the row the system SHALL still open the panel and keep the row's buttons disabled
13. WHEN the page is reloaded THEN the system SHALL show every panel closed
14. WHILE the viewport is 390 px wide the system SHALL stack the panel's two columns and the page SHALL NOT scroll horizontally

### S3: Rollback of the last update (P1)

The last `updated` request of a service can be undone from "Histórico"; images and compose go back, data does not (AD-009).

**Acceptance Criteria**

15. WHEN Guilherme opens `/historico` THEN the system SHALL show an enabled "Rollback" in "Ação" on the latest `updated` request of each unit whose `rollback_ready` is true, that has no `reverted` request of its own and with nothing `queued` or `running` for the unit, as in `.specs/features/notes-rollback-remote-host/captures/history-rollback.png`
16. IF `rollback_ready` is false or null THEN the system SHALL show "Rollback" disabled with "Imagem antiga removida do host" under it
17. IF a request is older than the unit's latest `updated`, was already undone, or has any other outcome THEN the system SHALL show "—" in "Ação"
18. WHEN Guilherme uses "Rollback" THEN the system SHALL show the dialog in `.specs/features/notes-rollback-remote-host/captures/rollback-dialog.png`; "Voltar para <version>" stays disabled until he ticks "Entendi que os dados não serão restaurados"; "Cancelar" closes it with no request
    - the update has a backup → its file name in "Backup antes do update"; no backup → "sem backup"
19. WHEN Guilherme confirms THEN the system SHALL call `POST /api/updates/{id}/rollback`, close the dialog on `202` and show the unit on `/` as "Revertendo"; on `409` or `422` the dialog SHALL stay open with the `message`
20. WHEN `POST /api/updates/{id}/rollback` is called THEN the system SHALL answer by these rules
    - eligible → `202` with `{ "id", "container", "status": "queued", "requested_at" }` and a request of kind `rollback`, `rollback_of` the update, `from_version` the installed version, `target_version` the version going back to; unknown id → `404` `not_found` "Atualização não encontrada."; not the unit's latest `updated`, or already undone → `422` `not_rollbackable` "Só a última atualização concluída pode ser desfeita."; `rollback_ready` not true → `422` `image_gone` "A imagem anterior não está mais no host."; the unit `queued` or `running` → `409` `already_queued`; no session → `401`
21. WHILE a rollback is `queued` or `running` the system SHALL list the unit on `/` with the "Revertendo" mark, the installed version → the version going back to and its actions disabled, even when it has no candidate, as in the top card of `.specs/features/notes-rollback-remote-host/captures/rollback-states.png`
22. WHEN the runner executes a rollback THEN the system SHALL take the previous image ids and tag from the undone update's record, resolve the unit from Docker's labels as it is now, put the images back under their references, set the compose tag back to the recorded tag for a fixed-tag unit, recreate the unit and its network dependents, and take no backup
    - a later attempt on the unit overwrote `<file>.diun-dashboard.bak` with the post-update file → the compose file still ends with the recorded previous tag
23. WHEN the unit is healthy after a rollback THEN the system SHALL write outcome `reverted` with detail "Voltou para <version>. Dados não restaurados; backup <file>", refresh the inventory before `done`, and "Histórico" SHALL show `Revertido` as in the middle card of `.specs/features/notes-rollback-remote-host/captures/rollback-states.png`, with the undone update showing "—"
24. IF the unit is not healthy after a rollback THEN the system SHALL write `rollback_unhealthy`, leave the unit as it is without moving it back to the newer version, and show "Precisa de atenção"
25. IF a previous image is gone when the runner executes the request THEN the system SHALL write `failed` with the image named in the detail and touch nothing
26. IF the runner restarts while a rollback is `running` THEN the system SHALL put the unit back as it was before the rollback and write `failed` with detail `interrupted`
27. WHEN a rollback is `reverted` THEN the system SHALL offer the undone version again on `/` with the verdict and marks of its analysis, as in the bottom card of `.specs/features/notes-rollback-remote-host/captures/rollback-states.png`
    - fixed tag → the notice is still `new` and not superseded, so the candidate returns; floating tag → the installed digest differs from the latest notice, so it returns
28. WHEN the runner finishes an inventory THEN the system SHALL set `rollback_ready` true on the latest `updated` request of each unit if every image in its record still exists on that unit's host, false otherwise
29. The system SHALL keep outcome `rolled_back` and its label "Rollback feito" for an automatic rollback of a failed update
30. WHEN the database file was created before this change THEN the system SHALL open it and add the new columns with their defaults, `kind` `update` for every existing request, without losing a row

### S4: A tag's variant is part of its version (P1)

`v3.4.2-cuda` is compared with other `-cuda` tags only, and an update never drops the variant.

**Acceptance Criteria**

31. The system SHALL read a tag as a version plus an optional variant from `config/variants.json`
    - `v3.4.2-cuda` → numbers 3.4.2, variant `cuda`; `v3.4.2-beta` and `v3.4.2-rc1` → not versions; `6.4.4.10685-ls321` → as today
32. WHEN a fixed-tag container has a variant THEN the system SHALL offer as candidate only a newer tag with the same variant
    - installed `v3.4.2-cuda`: notice `v3.5.0-cuda` → candidate `v3.5.0-cuda`; notice `v3.5.0` → none; installed `v3.4.2`, notice `v3.5.0-cuda` → none
33. IF the runner's target tag has a variant different from the installed one THEN the system SHALL refuse with outcome `failed`, touch nothing and keep the compose file unchanged
34. WHEN the update is a fixed-tag update THEN the compose file SHALL end with the candidate tag, variant included
    - `image: ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda` → `...:v3.5.0-cuda`
35. WHEN the analyzer reads the range of a variant row THEN the system SHALL select releases above the installed version and up to the candidate without their variants
    - `v3.4.2-cuda` → `v3.5.0-cuda` reads GitHub releases from above `v3.4.2` up to `v3.5.0`
36. The system SHALL carry in `deploy/diun/fixed-tag-labels.yml` the example label `diun.include_tags=^v?\d+\.\d+\.\d+-cuda$` for a service with a variant

### S5: A second host, pc-console (P1)

The runner on init01 reaches hosts declared in `config/hosts.json` over SSH and treats their containers like its own (AD-010).

**Acceptance Criteria**

37. WHEN the runner's inventory runs THEN the system SHALL read init01 through the local socket and each declared host over SSH, and every `container` row SHALL carry its `host`
    - `immich_machine_learning` on pc-console and a container of the same name on init01 → two rows
38. IF a host does not answer an inventory THEN the system SHALL keep its rows as last known, set its `reachable` false and `checked_at`, and still update every other host
39. WHILE a host is `offline` the system SHALL probe it every 5 minutes with a minimal command, and WHEN a probe answers THEN the system SHALL set `reachable` true and run that host's inventory at once
    - probe fails at 11:42 → `offline`; probe at 11:47 answers → `reachable`, inventory runs; probe at 11:47 fails → still `offline`
40. IF a container is absent from the inventory of a reachable host THEN the system SHALL delete its row
41. WHEN a row belongs to a host other than init01 THEN the system SHALL show the host as a tag beside the container name, as in the top card of `.specs/features/notes-rollback-remote-host/captures/remote-host.png`; init01 rows SHALL show no tag
42. WHILE a row's host is `offline` the system SHALL show the mark "Offline", the text "<host> não respondeu desde <HH:mm>. Mostrando o último estado conhecido." and the actions disabled with "Indisponível: host offline", as in the bottom card of `.specs/features/notes-rollback-remote-host/captures/remote-host.png`
43. WHEN `POST /api/updates` names a container on a reachable host THEN the system SHALL answer `202` and queue the request with that `host`; IF the host is not reachable THEN it SHALL answer `422` `host_unreachable` "O host não está respondendo." and queue nothing; IF the host is not declared or the container unknown on it THEN `422` `not_updatable`
    - `host` omitted → `init01`
44. WHEN the runner executes a request on a remote host THEN the system SHALL perform every effect through that host - Docker, compose, reading and editing the compose file, the backup, listing and pruning archives - and SHALL NOT open a path from that host's labels on its own disk
    - the unit's compose file path (from the labels) is absent on init01's disk and present on the host → the update ends `updated` and the file on the host has the new tag
45. WHEN a backup is taken for a remote unit THEN the system SHALL write the archive in that host's backup directory with the same 2 GB limit and the same two-newest pruning
46. IF any service of the unit carries the label `diun-dashboard.backup=false` THEN the system SHALL take no backup for the unit and the outcome SHALL read "sem backup"; any other value or no label keeps the backup
    - `false` → skipped; `true`, `False` or absent → backup taken
47. IF the host stops answering before the runner starts the request THEN the system SHALL write `failed` with "<host> não respondeu" and touch nothing; IF it stops during the update THEN `rollback_unhealthy` and no retry
48. WHEN `GET /api/summary` is read THEN `updatable_now` SHALL NOT count pending rows of an unreachable host, and "Atualizar seguras" SHALL skip them
49. WHEN Guilherme ignores a version on a remote row THEN the system SHALL hide only that unit, never a same-named row on another host
50. WHEN "Histórico" shows a request whose host is not init01 THEN the system SHALL show the host tag beside the service name
51. WHEN a rollback is requested for an update on a remote host THEN the runner SHALL execute it through that host, as in 44

## Out of scope

| Excluded | Why |
| --- | --- |
| Restoring volume backups on rollback | an image does not undo a migrated database and restoring the archive deletes everything written since; the dialog names the archive and says the restore is manual (AD-009) |
| Undoing anything but the last `updated` request of a unit | going back over a newer update has no defined state |
| Security from GitHub Security Advisories (CVE id, severity) | many apps here publish none, so the mark would be missing where it matters |
| Reordering the list or notifying on Telegram for security | the order is days behind; changing it is its own decision |
| Per-release note text and per-release summaries | the existing summary, expanded, was judged enough |
| A runner on pc-console talking to the web side | the database file cannot cross hosts and it would break the privilege split; wins only with three or more hosts |
| A unit that spans hosts (Immich server and ML in order) | separate rows by design; the same notes show on both |
| Auto-update when a host comes back | an update waits for a click |
| Keeping the notes panel open across a reload | not asked for; panels open closed |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Panel text for a row without a summary, other than `prerelease_only` | "Sem resumo: " plus the analysis reason sentence | the capture draws only the `prerelease_only` case; the pattern extends it | n |
| Clicking the row toggles the panel, not only the chevron | the whole row outside its buttons | the capture annotation says so and the user validated the frame | y |
| Host tag also in "Histórico" | beside the service name, same style as on `/` | the capture draws it only on `/`; the annotation says the rest of the row is the same | n |
| Unreachable on one failed attempt | one failed inventory or probe marks `offline` | the user chose 5-minute probes, not a count of failures | n |
| What a reachable host that lacks a declared container means | the row is deleted, like init01 today | the inventory replaces a reachable host's rows | n |
| Interrupted rollback outcome | `failed` with detail `interrupted`, because `rolled_back` already means automatic | design default | n |
| `hosts.json` is committed | no secret in it, only the key's path | `config/upstreams.json` is committed | n |
| Shortest security sentence that counts | 20 characters; a shorter citation is not a sentence and stores `security` false | a lone "." is a substring of any notes (Verifier finding) | n |
| Variants list | `["cuda"]` now; adding one is an edit to the file | the only variant in use | n |
| Pending analyses are read again once after deploy | one GitHub read and one model call per pending row | the user confirmed the defaults of the discovery | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| `security-mark.png`: the breaking box titled "Breaking change · v1.119.0 · release notes" | "Trecho de v1.119.0 · release notes", as `notes-panel.png` draws it | y - AD-012 |

The blue "PROPOSTA PARA VALIDAR" boxes, the section captions ("Host ligado", "Dashboard — durante") and the sample names, versions and times in the captures are review notes and sample data, not UI to build.

## Sources

- `.design/notes-security-rollback.md` - binding - the notes panel, the security mark and the rollback: decisions, states and migration
- `.design/remote-host.md` - binding - the remote host, the tag variant and the offline state
- [Figma "Diun Dashboard — Notas e Rollback"](https://www.figma.com/design/8nBtwb7XWYkDFY0yb8DKAG) - binding - frames 1 to 6, exported on 2026-12-06 (no structural capture; Figma gives none here)
- ![notes-panel](captures/notes-panel.png) - binding - the row with its notes panel open, with and without a summary
- ![security-mark](captures/security-mark.png) - binding - the `Segurança` mark and its citation box
- ![history-rollback](captures/history-rollback.png) - binding - the "Rollback" button in "Histórico", enabled and disabled
- ![rollback-dialog](captures/rollback-dialog.png) - binding - the confirmation dialog
- ![rollback-states](captures/rollback-states.png) - binding - "Revertendo", `Revertido`, and the offered version after a rollback
- ![remote-host](captures/remote-host.png) - binding - the host tag and the "Offline" row
- `.specs/features/diun-dashboard/plan.md` - the plan these extend: doors 1 to 6 and criteria for the update request, analysis and dashboard
