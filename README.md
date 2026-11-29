# Diun Dashboard

Dashboard for the Docker apps on init01. Diun announces new images, DeepSeek reads the release notes between the installed and the new version and marks breaking changes, and you update from the browser. The mark never blocks an update: a breaking or unknown verdict only asks for one more confirmation.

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

The first start creates the only account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` and refuses to start without them. Sign-up is disabled. Backups land in `~/diun-dashboard/backups`; the two newest per container are kept.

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
