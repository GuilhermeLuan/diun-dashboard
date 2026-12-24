# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Only the runner container has the Docker socket and host mounts; the web container has neither, and the two meet only through the shared SQLite file | the web side is exposed through Traefik; a compromised web process must not be root on init01 (`.design/diun-dashboard.md`, Key decision 1) | active | 2026-11-29 |
| AD-002 | There is no allow list: every container is updatable except database images, local builds and the dashboard's own containers; the runner derives directory, services and backup set from Docker labels and mounts | user: "Sem essa parte de whitlist e allowlist, remova isso" | active | 2026-11-29 |
| AD-003 | A release analysis is keyed by (`notes_repo`, `from_version`, `to_version`), computed once, and its verdict never blocks an update | `.design/diun-dashboard.md`, Key decisions 3 and 4 | active | 2026-11-29 |
| AD-004 | No agent or token access to updates; only the logged-in user requests updates | Asked "Qual agente grava pedidos em requests/ hoje?" - user: "ninguem usa mais" | active | 2026-11-29 |
| AD-005 | The only account is created at deploy from `ADMIN_EMAIL`/`ADMIN_PASSWORD`; sign-up is always refused | Asked "Como a sua conta de login é criada?" (deploy vs first sign-up) - user: "pelo deploy" | active | 2026-11-29 |
| AD-006 | A floating-tag candidate shows the newest release tag its analysis read (`4.0.15 → 4.0.16`), and `<tag>` only while nothing was analysed; the analysis key stays the digest | Asked "dashboard shows 4.0.15 → latest (AC 21), capture shows 4.0.15 → 4.0.16; which?" - user: "Show the version (Recommended)" | active | 2026-11-29 |
| AD-007 | "Pendentes" keeps the plan order (days behind, ties by container name); the capture drawing Immich first is a difference, not the rule | Asked "capture lists Immich first but gluetun is oldest; which order?" - user: "Days behind (Recommended)" | active | 2026-11-29 |
| AD-008 | The nine capture rows left after screens round 2 are approved departures: container subtitles, the not-yet-analysed version and "Lendo N release…", update progress by phase, backup names in `HHMMSS`, the plan's rollback sentence, and the Postgres row as one container | Asked "approve all 9 as differences, or build progress phases and Lendo N releases?" - user: "aprova todas as 9 como diferenças" | active | 2026-11-29 |
| AD-009 | A rollback is an `update_request` of kind `rollback` that names only the update it undoes; it restores images and the compose tag and never data, and takes no backup | Asked "Rollback: o que volta? (imagem e compose, ou também restaurar o backup dos dados)" - user: "1. Isso mesmo." (image and compose only); extends AD-001 | active | 2026-12-06 |
| AD-010 | Only the runner reaches another host, over SSH with a dedicated key it alone holds; hosts are declared in the runner's configuration, a container is identified by host and name, and every effect on a host (Docker, compose file, backup) goes through that host | Asked which way to add the Immich ML on pc-console (runner over SSH, notice-only, or a runner there) - user: "Acredio que isso, faca o teste ai paizao." (the SSH runner); extends AD-001 | active | 2026-12-06 |
| AD-011 | A service whose compose file carries the label `diun-dashboard.backup=false` is updated without a backup | Asked "O que fazer com o backup desse serviço?" (the ML model cache is several GB) - user: "Label para dispensar o backup (Recomendado)" | active | 2026-12-06 |
| AD-012 | The breaking box of the notes panel reads "Trecho de <version> · release notes", as in the update dialog, never "Breaking change · <version> · release notes" | Asked "Dois frames do Figma desenham rótulos diferentes para a caixa laranja do painel de notas… qual vale?" - user: "Trecho de <versão> · release notes (Recomendado)" | active | 2026-12-06 |
| AD-013 | The model that reads release notes is chosen per slot (principal, fallback) in the `setting` table (`llm_primary`, `llm_fallback`), read by the runner at the start of each analysis round; credentials stay in the environment (`OLLAMA_BASE_URL`, `DEEPSEEK_API_KEY`) and never reach the screen or the database | Asked "Como configurar o modelo principal e o de fallback?" - user: "Quero configurar as credencias no .env, porem quero ocnfigurar o modelo principal e de fallback pelo frotend."; names: "OLLAMA_BASE_URL + DEEPSEEK_API_KEY (Recomendado)"; extends AD-003 | active | 2026-12-12 |
| AD-014 | The Figma redesign (file `tQeAV4YUJzhbTWjvbjkkMC`) replaces the earlier captures: "Pendentes" is split into "Precisa de você", "Prontas para atualizar", "Em andamento" and "Só aviso" (AD-007's order now applies inside each), the stat cards give way to the "Dias de atraso" chart, the excerpt box reads "Trecho de <version>" (replaces AD-012), the header drops the count of updates today and "Histórico" drops "Pedido por" | Asked for the redesign with the Figma link - user: "vamos mexer on novo redesign" | active | 2026-12-24 |

## Testing

> From `package.json`, `vitest.config.ts`, `.github/workflows/image.yml` - confirmed by the user on 2026-12-12 ("Aprovado, pode implementar").

| Code layer | Test type | Depth | Location | Command |
| --- | --- | --- | --- | --- |
| Rules, runner, server functions, route handlers | unit (vitest) | 1:1 to criteria, each failure branch | `tests/unit/*.test.ts` | `npx vitest run <file> --reporter=verbose` |
| Screens | e2e (Playwright) | existing flows; a new screen gets a walk | `e2e/*.spec.ts` | `npx playwright test --reporter=list` |
| Build gate | type check, whole unit suite | every commit | - | `npx tsc --noEmit; npx vitest run --reporter=verbose` |
