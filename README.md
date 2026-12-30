# Diun Dashboard

Dashboard for the Docker apps on init01. Diun announces new images, a model (a local Ollama, DeepSeek or OpenCode Go) reads the release notes between the installed and the new version and marks breaking changes, and you update from the browser. The mark never blocks an update: a breaking or unknown verdict only asks for one more confirmation.

Two containers come from one image:

- `web` serves the UI behind Traefik. It has no Docker socket and no host mount.
- `runner` holds the Docker socket and `/home/guilherme`. It inventories containers every 6 hours, analyses release notes, and runs the queued updates one at a time (backup, recreate, health check, rollback). It publishes no port.

Both share the SQLite file in the `data` volume.

## Deploy

```sh
ssh init01
git clone <repo> ~/diun-dashboard && cd ~/diun-dashboard
cp .env.example .env   # fill ADMIN_EMAIL, ADMIN_PASSWORD, BETTER_AUTH_SECRET, DIUN_WEBHOOK_SECRET, SUMMARY_TOKEN, DEEPSEEK_API_KEY
echo "$GHCR_PAT" | docker login ghcr.io -u GuilhermeLuan --password-stdin   # PAT with read:packages; the package is private
docker compose pull && docker compose up -d
```

CI (`.github/workflows/image.yml`) runs the typecheck and unit tests on every push, then publishes `ghcr.io/guilhermeluan/diun-dashboard` as `latest` and `sha-<short>` from `main`, and `<version>` from `v*` tags. Pin a build with `DASHBOARD_TAG=sha-abc1234` in `.env`; `docker compose up -d --build` still builds locally.

The first start creates the only account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` and refuses to start without them. Sign-up is disabled. Backups land in `~/diun-dashboard/backups`; the two newest per container are kept, with no expiry by age. The size limit (measured before compression, 2 GB unless `BACKUP_LIMIT_MB` says otherwise) is changed on the **Configurações** tab, which can also delete every backup on every host. When a backup fails (for example over the limit), the row's "⋯" menu offers "Atualizar sem backup" for that one update.

On the **Configurações** tab, **E-mail** configures the SMTP server, the recipients and what triggers a notice: **Todas as atualizações**, **Só correções de segurança** or **Só breaking changes**. Saving starts the notices from updates detected after that moment (older pending rows are not backfilled), and each recipient gets a separate message. Changing the filter discards notices still queued under the old one. **Enviar e-mail de teste** sends a manual test to everyone on the list. The runner reuses one pooled SMTP transport per round, aborts the remaining sends after the first auth/connection failure and caps a round at 20 seconds, so an unreachable server does not hold the update loop. The SMTP password is stored in plain text inside the SQLite database (`setting.email_config` in the `data` volume): protect that volume and its backups and prefer a dedicated app password. It is never returned by the API and never written to the logs. Links in the messages use `BETTER_AUTH_URL`, falling back to `https://DASHBOARD_HOST`.

## Model for the release notes

Credentials stay in `.env`; the primary and the fallback model are chosen on the **Configurações** tab. Without a saved choice, DeepSeek (`DEEPSEEK_MODEL`, default `deepseek-chat`) is the only model.

- `DEEPSEEK_API_KEY` enables DeepSeek. `OLLAMA_BASE_URL` (e.g. `http://192.168.x.x:11434/v1`) enables Ollama; the runner runs in Docker, so use the GPU machine's IP or `host.docker.internal`, and start Ollama with `OLLAMA_HOST=0.0.0.0` (port 11434).
- `OPENCODE_API_KEY` enables OpenCode Go (e.g. `deepseek-v4.1-flash`). Choose it on the tab: having the key alone does not change the default. Only its chat-completions models are listed. Go is [meant for coding agents](https://opencode.ai/docs/console/go/#where-can-i-use-it) and monitors traffic, so keep a fallback configured.
- If the primary fails (network, the 60 s timeout, an HTTP error, a reply that is not JSON), the same notes go to the fallback, and the rest of that analysis round skips the primary. The next round tries it again. If both fail the analysis is stored as `fetch_failed`.
- Ollama truncates silently at 4096 tokens of context by default and the OpenAI-compatible API cannot raise it per request: start it with `OLLAMA_CONTEXT_LENGTH=8192` (or 16384), since notes for up to 20 releases go past 4096.
- Use an instruct variant (`qwen2.5:3b-instruct`, `qwen3:4b-instruct`). Qwen3 with thinking on returns `<think>…` before the JSON and breaks the parse.
- The first call after loading a model can exceed the 60 s timeout (`TIMEOUT_MS` in `src/runner/analyzer.ts`) and be stored as `fetch_failed`; raise it if that happens.
- Analyses already stored keep the model that wrote them; only new ones use the new choice.

An image that only says which commit it was built from (gluetun on `latest`) follows a branch, and the releases may come from another one. For it the model reads the commit messages between the installed commit and the new image's `org.opencontainers.image.revision` label, read from Docker Hub or ghcr.io without pulling the image. An image without version or commit labels is looked up by the ghcr.io tag that points at it, a version or a full commit (streamystats).

## Logs and re-analysis

The **Logs** tab lists what the runner did, newest first (the last 200 events, or only the errors): each model call with its provider, model, address, status and duration, why a call failed (the first 300 characters of a reply that is not JSON), the GitHub release lookups, every step of an update or rollback, each inventory round and the hosts going offline or coming back. The same lines go to `docker compose logs runner`. Keys and tokens are taken out before anything is stored or printed, and events older than 14 days are deleted at the start of each inventory round.

Each row has **Analisar de novo** in its "⋯" menu, and the Pendentes list has **Reanalisar falhas** while a row shows "Análise falhou". The runner redoes one row per turn, between queued updates, and the new analysis replaces the old one even if it fails again.

## Cutover from homelab-guardian

Do these in order. Each step can be undone until the next one starts.

1. Deploy the dashboard with homelab-guardian still running, and check the dashboard lists the containers.
2. Run one floating-tag update end to end from the dashboard (a `latest` app, not a database), and check it reaches "Atualizado" in Histórico.
3. Switch off homelab-guardian's inventory and updater crons, and replace Diun's script notifier with the webhook: copy `deploy/diun/diun.yml` over `~/diun/diun.yml`, put the real `DIUN_WEBHOOK_SECRET` in it, keep the `DIUN_NOTIF_TELEGRAM_TOKEN` and `DIUN_NOTIF_TELEGRAM_CHATIDS` environment variables in `~/diun/docker-compose.yml` (the Telegram credentials live there, not in the file), drop the `/events` mount, and `docker compose up -d` in `~/diun`.
4. Add the watch-repo labels from `deploy/diun/fixed-tag-labels.yml` to each fixed-tag service (immich, komodo, opencloud) and redeploy those stacks.

## Homepage widget

Add to Homepage's `services.yaml`. Homepage and `diun-dashboard-web` share `proxy-network`, so the URL stays on the internal network.

```yaml
- Infra:
    - Diun Dashboard:
        href: https://updates.dosk-homelab.com.br
        icon: https://updates.dosk-homelab.com.br/apple-icon.png
        widget:
          type: customapi
          url: http://diun-dashboard-web:3000/api/summary
          refreshInterval: 60000
          headers:
            X-Summary-Token: "{{HOMEPAGE_VAR_DIUN_SUMMARY_TOKEN}}"
          mappings:
            - field: pending
              label: Pendentes
              format: number
            - field: breaking
              label: Breaking
              format: number
            - field: oldest_days
              label: Dias de atraso
              format: number
            - field: attention
              label: Atenção
              format: number
```

The token only reads the summary; it cannot request or read updates.

## Development

```sh
npm install
npx vitest run --reporter=verbose      # unit
npx playwright test --reporter=list    # e2e, builds and serves on :3100 with a fixture database
```
