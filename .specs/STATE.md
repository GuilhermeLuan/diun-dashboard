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
