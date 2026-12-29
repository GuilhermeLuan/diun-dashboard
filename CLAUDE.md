# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

CI runs Node 26.15.1. There is no linter; the gate for every commit is typecheck plus the whole unit suite.

```sh
npx tsc --noEmit                                          # typecheck
npx vitest run --reporter=verbose                         # all unit tests
npx vitest run tests/unit/rollback.test.ts -t "name"      # one file / one test
npx playwright test --reporter=list                       # all e2e
npx playwright test e2e/history.spec.ts -g "name"         # one spec / one test
npm audit --audit-level=moderate                          # also a CI gate
```

- Playwright deletes its temp database, builds the app and serves it on :3100, so nothing else may use that port.
- A new e2e spec only runs if its name is added to a project's `testMatch` in `playwright.config.ts` (`signed-in` or `signed-out`).
- The database defaults to `/data/diun-dashboard.db`; set `DB_PATH` to run anything outside Docker. `npx tsx src/server/boot.ts` creates the tables and the only account, and needs `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `BETTER_AUTH_SECRET`.
- `npm run runner` acts on the real Docker socket and the hosts in `config/hosts.json`. Do not start it just to try a change; use the in-memory host in `tests/helpers/memhost.ts`.

## Architecture

One image runs as two containers that communicate **only through the shared SQLite file** (AD-001):

- **web** (Next.js App Router: `src/app`, `src/components`, `src/server`) is exposed through Traefik and has no Docker socket and no host mounts. It never acts on a container; it writes rows for the runner.
- **runner** (`src/runner/main.ts`) holds the Docker socket and is the only side that reaches other hosts, over SSH. It is a single loop handling one thing per turn, in this order: asked-for backup clean-up, queued request, inventory (every 6 h or when asked), host probe (every 5 min), one asked-for re-analysis, pending analyses.

`src/lib` holds the rules both sides share. Anything that needs Docker, SSH or host files belongs in `src/runner`.

### Data flow

1. Diun posts to `/api/diun`, which stores an `update_event`. The runner's inventory fills `container`.
2. `buildBoard` (`src/lib/candidates.ts`) derives the pending rows from containers, events, analyses and requests on every read; the board is not stored. `loadBoard` (`src/server/board.ts`) loads it and removes dismissed versions. Pages, API routes and the Homepage summary all use this.
3. `src/runner/analyzer.ts` reads the GitHub releases between two versions and asks the model for a verdict. An analysis is keyed by (`notes_repo`, `from_version`, `to_version`) and normally computed once. A container known only by its commit (gluetun on `latest`, streamystats) is read from the commit messages up to the new image's `revision` label or commit tag instead (`src/runner/registry.ts`, AD-017). `src/lib/analysis.ts` checks the quoted excerpts against the notes.
4. The browser posts to `/api/updates`, which queues an `update_request`. The runner claims it, runs it, and the row's client component polls until it is `done`. The target and the analysis come from the server's own board, never from the client.
5. "Já atualizei", "Analisar de novo" and "Limpar backups" are requests too: keys in the `setting` table that the runner picks up and clears or outdates.

### Concepts that span files

- **Unit**: what an update acts on. The named container plus same-project containers sharing its `notes_repo`; containers on its network namespace are recreated with it (`src/runner/unit.ts`). Rules about "the latest request" must compare by the unit's members, not by one container name.
- **Fixed and floating tags** differ throughout: a fixed tag moves to a newer tag by editing the compose file; a floating tag is pulled again and identified by digest, and shows the release its analysis read (AD-006).
- **Host**: containers are identified by (host, name). `init01` is `LOCAL_HOST`; its unit keys carry no host prefix, so older dismissals keep working. All effects go through the `Host` interface in `src/runner/executor.ts`.
- **Updating safely**: the recovery state is saved in `update_request.previous` before anything is touched, so a restarted runner can roll back an interrupted update. The inventory is refreshed before `done` is written, so the UI never sees `done` with the old version.

### Changing the schema

There is no migration tool. In `src/lib/db.ts`, a new column goes in three places: the Drizzle table, the DDL string, and `migrate()` for existing databases (covered by `tests/unit/migration.test.ts`).

## Rules that must hold

- A verdict never blocks an update; it only asks for one more confirmation (AD-003).
- Only the logged-in user can request updates. `SUMMARY_TOKEN` reads the summary and nothing else (AD-004).
- There is no allow list. Only database images, local builds, containers without compose and the dashboard itself are not updatable (AD-002).
- A rollback restores images and the compose tag, never data (AD-009).
- Model credentials stay in the environment and never reach the database, the logs or the screen (AD-013). Log through `logEvent` (`src/lib/logs.ts`), which redacts them.
- `fetch_failed` analyses are retried on inventory rounds, not on the idle tick, because of GitHub's rate limit.

## Conventions

- UI text and API messages are in Brazilian Portuguese; code, comments and docs are in English. Times are shown in `America/Sao_Paulo` (`src/lib/time.ts`).
- `.specs/STATE.md` records the decisions cited as `AD-0xx` in code and docs; read it before changing behavior they cover. Feature plans and verification live in `.specs/features/`, discovery docs in `.design/`.
- `.specs/LESSONS.md` is generated; do not edit it by hand.
- `config/upstreams.json` maps an image to the GitHub repo its notes come from; `config/variants.json` lists tag suffixes such as `cuda` that an update must not change.
- Deploy, model setup and the Homepage widget are documented in `README.md`.
