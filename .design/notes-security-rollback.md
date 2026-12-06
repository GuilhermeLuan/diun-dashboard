# Release notes panel, security mark and manual rollback

> Plan from this document. Each slice below carries its own shape - copy it, do not re-derive it.
> Status: confirmed by Guilherme, 2026-12-06 - build all three, screens validated in Figma.

## Situation

- Project: in steady use - the dashboard has run updates on init01 since the 2026-11-29 design; single user.
- Decision: committed by Guilherme, 2026-12-06, in this discovery (asked for the three changes and confirmed every default below).
- In flight: copies the release analysis (verdict, literal excerpt, computed once per range) and the runner's automatic rollback of a failed update as precedent; the slices of `.design/diun-dashboard.md` stay as they are, including list order, the Telegram notice and the update confirmation.
- At stake: rollback is expensive to get wrong - it recreates containers that hold personal data (Immich, OpenCloud, Papra) and does not restore their data; the notes panel and the security mark are reverted in an afternoon.

## Problem

Absence, three times over, for the one user.

- **Notes.** The row shows 2-3 lines of summary; the rest of the release notes live on GitHub, and opening them before each update is the habit this dashboard exists to remove. Today Guilherme opens GitHub from the row's confirmation dialog, which only appears for `breaking` and `unknown`.
- **Security.** A release that fixes a vulnerability looks like any other row, and updates are postponed (95 Diun events in three weeks, in the first design). Nobody can say how many of them carried a security fix: it was never extracted from the notes, so that number is unmeasured, not small.
- **Rollback.** The runner undoes an update only when the health check fails. When an update starts fine and turns out wrong a day later, the substitute is SSH: retag the old image, edit the compose file by hand, recreate the unit. How often this happened is untracked; Guilherme asked for it after the Bookorbit update of 2026-12-06.

## Success

- Worked if: by 2027-02-28 no pending row carrying the security mark is older than 7 days, and the next update that has to be undone is undone from the dashboard, with no SSH to init01.
- Going wrong: the mark is on more than half of the rows (the model over-flags) or on none while a release notes page plainly says "security"; a rollback ends in `rollback_unhealthy` because the old version cannot read data the new one migrated.
- Review: 2027-01-31, together with the first design's review - Guilherme, reading `release_analysis` marks against the rows he updated first, and `update_request` rollbacks against the `updated` rows they undid.

## Boundary

In: an expandable notes panel on each dashboard row; a security mark with its citation; a manual rollback of the last update of a unit, from History.

Out:
- Restoring volume backups on rollback - an update that migrated data is not undone by an image, and restoring the archive deletes everything written since; the confirmation names the archive and says the restore is manual.
- Undoing anything but the last `updated` request of a unit - going back over a newer update has no defined state.
- Security from GitHub Security Advisories (CVE id, severity) - many apps here publish none, so the mark would be missing exactly where it matters.
- Reordering the list or notifying on Telegram for security - the order is days behind, and changing it is its own decision.
- Per-release note text and per-release summaries - the existing summary, expanded, was judged enough.

Unchanged: the `rolled_back` outcome and its label ("Rollback feito") keep meaning an automatic rollback after a failed update; Inventory and Update Event; the confirmation dialog of an update; "Ignorar versão" and "Já atualizei".

## Shape

The record stays `update_request`, which gains a kind (`update` or `rollback`) and the link to the update it undoes, and `release_analysis` gains a security mark with its citation. A rollback is a request like any other: the caller names only the update to undo, and the runner puts the previous images and tag back and recreates the unit. The door is that a rollback restores images and compose but never data, so an update that migrated a database is not undone by it; restoring the backup as an option is a new decision, not a flag. The heavier version - restore the archive too - wins only if data migrations break updates here often, and nobody has reported one.

## Key decisions

1. **A rollback is an `update_request` of kind `rollback` that names only the update it undoes; the runner takes everything else from that update's record and from the unit as Docker describes it now, never from the caller.** This extends the first design's Key decision 1: the web side decides eligibility from its own view and cannot choose how.
2. **A rollback restores images and the compose tag, never data.** The confirmation says so and shows the backup archive of the update; restoring volumes stays manual. No backup is taken for a rollback, because nothing it touches is data.
3. **Only the latest `updated` request of a unit can be undone, once.** It is eligible when no rollback of it exists, nothing is `queued` or `running` for the unit, and its previous images are still on the host. Undoing an older update, or an update already undone, is refused.
4. **An undo is derived from what the update recorded (previous image ids and previous tag) plus the unit as it is now, never from the compose backup copy.** Any later attempt on the same unit, even one that finds nothing new, overwrites that copy with the post-update file. Do not copy the automatic rollback here.
5. **Whether the previous image is still on the host is a fact only the runner can read.** The runner records it on the update at every inventory run and checks again at execution; the web side reads the recorded flag and shows the button from it. A stale flag costs a refused rollback, never a wrong one.
6. **A manual rollback that ends healthy is `reverted`; unhealthy is `rollback_unhealthy`; an image that vanished between click and run is `failed`.** After `rollback_unhealthy` the unit is left as it is: the runner does not flip it back to the newer version, because moving a unit between versions twice over its data is worse than stopping for a human.
7. **The security mark is independent of the verdict and counts only when its citation is a literal substring of the notes read.** This extends the first design's Key decision 3. Absence of the mark means "not found", never "none".
8. **The notes panel adds no endpoint and no storage: it renders what the analysis already holds.** A summary that does not exist is not generated for it.

## Work

| Slice | Delivers | Status |
|---|---|---|
| [Release Analysis](#release-analysis) | security mark and citation per analysis, pending analyses re-read once | open — 1 default taken |
| [Update Request](#update-request) | queued rollback executed by the runner, previous-image flag kept current | open — 1 default taken |
| [Dashboard](#dashboard) | notes panel on the row, security mark, a unit shown while its rollback runs | clear |
| [History](#history) | Rollback button, confirmation dialog, `Revertido` result | clear |

Order: Release Analysis → Update Request → Dashboard → History.

Already handled by existing code: automatic rollback of a failed update (`rolled_back`) → the runner, unchanged; a unit whose rollback finished gets its candidate back → the candidate rules read the installed version, and a dismissed version stays dismissed as today; one request at a time per host and per unit → the claim and the busy refusal of an update.

Derivable from the repository, left to the plan: copy text in pt-BR, trimming, the `422` and `409` shapes - all as Update Request does them; badge and chip styling - as the existing Badge does, with one new tone below. Drawings: Figma file in Sources, frames 1, 2, 3, 4 and 5.

### Release Analysis

**Delivers** a security mark for each analysis, with the sentence from the notes that justifies it. **Status: open.** Extends Key decision 7.

| State | What should happen |
|---|---|
| Notes read, the model cites a security sentence found in them | `security` true and the sentence saved; the mark shows |
| The model claims a fix but its sentence is not in the notes | `security` false, nothing saved, no mark |
| Notes read, no security text | `security` false, no mark |
| No notes read (no notes repo, no range, only pre-releases, fetch failed) | `security` stays unset; no mark, and no re-read loop |
| Analysis made before this existed, pending, notes were read | read again once, on the next analysis pass, and `security` is set |
| Analysis made before this existed, no longer pending | untouched |

Table `release_analysis`; adds two columns, nothing else changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `security` | integer (boolean) | yes | | null = not asked yet (rows from before); false = asked, none found; true = found |
| `security_excerpt` | text | yes | | the literal sentence, set only when `security` is true |

Alternatives considered: GitHub Security Advisories - wins if Guilherme wants the CVE id and severity and the apps he runs publish advisories.

Open, default taken:
1. Reprocessing the pending analyses costs one GitHub read and one model call per pending row, since note bodies are not stored - default: accept it once, on the first analysis pass after deploy.

### Update Request

**Delivers** a rollback queued from an `updated` request and executed by the runner. **Status: open. This slice holds the door (Key decisions 1-6).**

| State | What should happen | Caller sees |
|---|---|---|
| Eligible update | row `queued`, kind `rollback`, linked to the update | `202` with the request |
| Request does not exist | nothing queued | `404` |
| Not the unit's latest `updated`, or already undone | nothing queued | `422` "Só a última atualização concluída pode ser desfeita." |
| Previous image gone or not yet checked | nothing queued | `422` "A imagem anterior não está mais no host." |
| Its unit already `queued` or `running` | nothing queued | `409` with the existing request |
| Previous image vanished between click and run | `failed`, unit untouched | outcome with detail |
| Rolled back and healthy | `reverted`; inventory refreshed before `done` | outcome in History |
| Rolled back and not healthy | `rollback_unhealthy`, unit left as it is (Key decision 6) | "Precisa de atenção" |
| Runner restarted while `running` | unit put back as it was before the rollback, `failed` with detail `interrupted` | outcome in History |

`POST /api/updates/{id}/rollback` no body → `202` `{ "id", "container", "status", "requested_at" }`, `{id}` being the `updated` request to undo.

Table `update_request`; adds three columns, nothing else changes.

| Column | Type | Null | References | Note |
|---|---|---|---|---|
| `kind` | text | no | | `update` (default, every existing row) \| `rollback` |
| `rollback_of` | integer | yes | `update_request.id` | the update this request undoes; set only for `rollback`. `target_version` holds the version going back to, `from_version` the one being left |
| `rollback_ready` | integer (boolean) | yes | | on `updated` rows only; written by the runner each inventory run: previous images still on the host. null = not checked yet |

```mermaid
sequenceDiagram
  participant W as Web
  participant DB as SQLite
  participant R as Runner
  participant D as Docker / compose
  W->>DB: read update {id}, its unit, later requests
  alt not latest updated, already undone, or flag not true
    W-->>W: 422 — nothing queued
  end
  W->>DB: BEGIN · refuse if unit queued or running (409) · insert queued, kind rollback, rollback_of · COMMIT
  R->>DB: claim oldest queued → running
  R->>DB: read the undone update's previous images and tag
  R->>D: resolve unit from labels · do previous images exist?
  alt an image is gone
    R->>DB: done / failed
  end
  R->>DB: save the state before the rollback
  R->>D: fixed: set tag back · retag previous images · recreate unit and dependents · health check
  alt healthy
    R->>DB: refresh inventory · done / reverted
  else not healthy
    R->>DB: done / rollback_unhealthy — unit left as it is
  end
```

Alternatives considered: a separate `rollback` table - wins if a rollback ever needs columns an update does not; today the unit lock, the queue and the History all want one table.

Open, default taken:
1. A restart in the middle of a rollback - default: the existing recovery returns the unit to the state before the request and the row ends `failed`, not `rolled_back`, which already means an automatic rollback.

### Dashboard

**Delivers** the notes panel on each row, the security mark next to the verdict, and a unit visible while its rollback runs. **Status: clear.** Frames 1, 4 and 5. Extends Key decision 8.

| State | What should happen |
|---|---|
| Row closed | as today, plus the `Segurança` mark beside the verdict when `security` is true |
| Click on the row outside its buttons, or on the chevron | the panel opens in place; a second click closes it |
| Analysis with a summary | panel shows the summary, the security citation if any, the breaking citation if any, the releases read and the link to the full notes |
| Both security and breaking | both marks, both citations, security first |
| Analysis without a summary (only pre-releases, no notes repo, no range, fetch failed) | panel shows the reason text and the link when there is one; releases read: "nenhuma" |
| Not analysed yet | panel shows "Analisando as release notes…" |
| Update `queued` or `running` | the panel still opens; the buttons are disabled as today |
| Rollback `queued` or `running` for a unit with no candidate | the unit is listed with the "Revertendo" mark, installed version → version going back to, and disabled actions; today a unit with no candidate has no row |
| Rollback done | the row shows the version that was undone as the candidate again, with the verdict and marks of its analysis |
| Several rows open | each independent; open state is not kept across a reload |

The `Segurança` mark is a new tone: text `#6d28d9`, background `#f1ebfd`, a shield in place of the dot. Green, orange and red already carry other meanings.

### History

**Delivers** the Rollback button, its confirmation dialog and the `Revertido` result. **Status: clear.** Frames 2, 3 and 4. Extends Key decisions 2, 3 and 5.

| State | What should happen | Caller sees |
|---|---|---|
| Latest `updated` of its unit, flag true | "Rollback" enabled; click opens the dialog | button |
| Latest `updated`, flag false or null | button disabled with the reason | "Imagem antiga removida do host" |
| Older update, an update already undone, any other outcome | no action | "—" |
| Dialog open | versions left and going back to, what is restored (image and compose) and what is not (data), the archive of the update, what happens if it fails, what comes after | the text of frame 3 |
| Checkbox not ticked | confirm disabled | "Entendi que os dados não serão restaurados" |
| Confirm | `POST` from Update Request; on `202` the dialog closes and the Dashboard shows the unit as "Revertendo" | row |
| `409` or `422` | dialog stays, shows the message | the reason string of Update Request |
| `reverted` | History row with the result `Revertido`, detail "Voltou para vX. Dados não restaurados; backup …"; the undone update loses its button | tone info |
| `rollback_unhealthy` | "Precisa de atenção" as for any update | tone danger |

## Migration

The product is in use, and the database is one file shared by web and runner.

1. The schema bootstrap only creates missing tables: the five new columns have to be added to the tables that already exist, in place, with `kind` defaulting to `update`.
2. Deploy the runner before the web side. An old runner would run a queued `rollback` as an update, because it does not know `kind`.
3. Existing `updated` rows need no backfill: the update already recorded its previous image ids and tag. They show a disabled button until the runner's first inventory run sets `rollback_ready`.
4. Pending analyses are read again once after deploy (Release Analysis, default 1).

## Sources

- `.design/diun-dashboard.md` - Key decisions 1 and 3 and the slices this one extends.
- `.specs/STATE.md` - AD-001, the privilege split between web and runner.
- Figma "Diun Dashboard — Notas e Rollback" (https://www.figma.com/design/8nBtwb7XWYkDFY0yb8DKAG) - frames 1 to 5, validated by Guilherme on 2026-12-06.
