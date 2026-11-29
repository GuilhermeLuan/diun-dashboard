import { container, openDb, releaseAnalysis, updateEvent, updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";

const DAY = 86_400_000;

let shared: ReturnType<typeof openDb> | undefined;
export function fixtureDb() {
  shared ??= openDb(E2E_ENV.DB_PATH);
  return shared;
}

type Opts = { empty?: boolean };

/** The state the Figma captures draw, relative to now. */
export function resetFixture(o: Opts = {}) {
  const db = fixtureDb();
  const now = Date.now();
  const ago = (d: number, h = 0) => new Date(now - d * DAY - h * 3_600_000);
  db.delete(updateRequest).run();
  db.delete(releaseAnalysis).run();
  db.delete(updateEvent).run();
  db.delete(container).run();
  const c = (name: string, repo: string, o: Partial<typeof container.$inferInsert> = {}) => ({
    name, repo, image: `${repo}:${o.tag ?? "latest"}`, tag: "latest", tagKind: "floating", updatable: true, refreshedAt: new Date(now - 12 * 60_000),
    project: name, projectDir: `/home/guilherme/${name}`, composeService: name, digest: `sha256:${name}-old`, ...o,
  });
  db.insert(container).values([
    c("immich_server", "ghcr.io/immich-app/immich-server", { tag: "v3.4.2", tagKind: "fixed", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich", project: "immich" }),
    c("immich_machine_learning", "ghcr.io/immich-app/immich-machine-learning", { tag: "v3.4.2", tagKind: "fixed", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich", project: "immich" }),
    c("gluetun", "qmcgaw/gluetun", { version: "e524bca (2026-11-07)", versionSource: "commit", notesRepo: "qdm12/gluetun", project: "qbittorrent" }),
    c("sonarr", "lscr.io/linuxserver/sonarr", { version: "4.0.15", versionSource: "label", notesRepo: "Sonarr/Sonarr", project: "arr-stack" }),
    c("traefik", "traefik", { version: "3.6.1", versionSource: "label", notesRepo: "traefik/traefik", project: "Traefik" }),
    c("radarr", "lscr.io/linuxserver/radarr", { version: "5.26.2", versionSource: "label", notesRepo: "Radarr/Radarr", project: "arr-stack" }),
    c("uptime-kuma", "louislam/uptime-kuma", { tag: "2", version: "2.0.1", versionSource: "package", notesRepo: "louislam/uptime-kuma" }),
    c("streamystats-nextjs-app-1", "ghcr.io/fredrikburmester/streamystats-nextjs", { version: "2.9.0", versionSource: "label", notesRepo: "fredrikburmester/streamystats", project: "streamystats" }),
    c("qbittorrent", "lscr.io/linuxserver/qbittorrent", { version: "5.1.2", versionSource: "label", notesRepo: "qbittorrent/qBittorrent" }),
    c("planilha-db", "postgres", { tag: "17-alpine", updatable: false, notUpdatableReason: "database", project: "rea-planilha-do-breno", digest: "sha256:f9cf3e1a2b7c" }),
  ]).run();
  if (o.empty) return db;
  const ev = (image: string, digest: string, receivedAt: Date, status = "update") => ({ image, digest, receivedAt, status });
  db.insert(updateEvent).values([
    ev("ghcr.io/immich-app/immich-server:v3.5.0", "sha256:im", ago(5), "new"),
    ev("ghcr.io/immich-app/immich-machine-learning:v3.5.0", "sha256:ml", ago(5), "new"),
    ev("docker.io/qmcgaw/gluetun:latest", "sha256:gluetun-new", ago(22)),
    ev("lscr.io/linuxserver/sonarr:latest", "sha256:sonarr-new", ago(4)),
    ev("docker.io/library/traefik:latest", "sha256:traefik-new", ago(4, 2)),
    ev("lscr.io/linuxserver/radarr:latest", "sha256:radarr-new", ago(3)),
    ev("docker.io/louislam/uptime-kuma:2", "sha256:kuma-new", ago(3, 1)),
    ev("ghcr.io/fredrikburmester/streamystats-nextjs:latest", "sha256:stream-new", ago(2)),
    ev("lscr.io/linuxserver/qbittorrent:latest", "sha256:qbit-new", ago(1)),
    ev("docker.io/library/postgres:17-alpine", "sha256:pg-new", ago(1)),
  ]).run();
  const an = (notesRepo: string, fromVersion: string, toVersion: string, verdict: string, x: Partial<typeof releaseAnalysis.$inferInsert> = {}) => ({ notesRepo, fromVersion, toVersion, verdict, analysedAt: new Date(now), ...x });
  db.insert(releaseAnalysis).values([
    an("immich-app/immich", "v3.4.2", "v3.5.0", "breaking", {
      excerpt: "BREAKING: DB_HOSTNAME, DB_USERNAME, DB_PASSWORD and DB_DATABASE_NAME have been renamed to IMMICH_DB_*. Update your .env before upgrading.",
      summary: "As variáveis DB_* foram renomeadas para IMMICH_DB_*; sem ajustar o .env o servidor não sobe.",
      releases: JSON.stringify(["v3.5.0", "v3.4.4", "v3.4.3"]),
    }),
    an("qdm12/gluetun", "e524bca (2026-11-07)", "digest:gluetun-new", "unknown", { reason: "no_range" }),
    an("Sonarr/Sonarr", "4.0.15", "digest:sonarr-new", "safe", { summary: "Correções em indexadores e na fila de downloads. Nada de configuração muda.", releases: JSON.stringify(["4.0.16"]) }),
    an("traefik/traefik", "3.6.1", "digest:traefik-new", "safe", { summary: "Correção de segurança no roteamento HTTP/3.", releases: JSON.stringify(["v3.6.2"]) }),
    an("Radarr/Radarr", "5.26.2", "digest:radarr-new", "safe", { summary: "Novo filtro de idioma e correções de UI.", releases: JSON.stringify(["5.27.0"]) }),
    an("fredrikburmester/streamystats", "2.9.0", "digest:stream-new", "safe", { summary: "Melhorias no job server." }),
    an("qbittorrent/qBittorrent", "5.1.2", "digest:qbit-new", "safe", { summary: "Correções de estabilidade." }),
  ]).run();
  const rq = (container: string, status: string, outcome: string | null, requestedAt: Date, x: Partial<typeof updateRequest.$inferInsert> = {}) => ({ container, status, outcome, requestedAt, requestedBy: E2E_ENV.ADMIN_EMAIL, ...x });
  db.insert(updateRequest).values([
    rq("uptime-kuma", "done", "refused", ago(1, 2), { detail: "Limite diário de atualizações atingido.", fromVersion: "2.0.0", finishedAt: ago(1, 2) }),
    rq("radarr", "done", "no_update", ago(1, 1), { detail: "O pull não trouxe imagem nova.", fromVersion: "5.26.1", finishedAt: ago(1, 1) }),
    rq("sonarr", "done", "updated", ago(0, 4), { fromVersion: "4.0.14", backup: "/home/guilherme/diun-dashboard/backups/sonarr-20261129-110500.tar.gz", finishedAt: ago(0, 4) }),
    rq("qbittorrent", "done", "rolled_back", ago(0, 1), { fromVersion: "5.1.2", detail: "A nova imagem falhou no health check; a versão anterior está rodando. Backup: qbittorrent-20261129-1432.tar.gz", finishedAt: ago(0, 1) }),
    rq("streamystats-nextjs-app-1", "running", null, new Date(now - 60_000), { fromVersion: "2.9.0", startedAt: new Date(now - 50_000) }),
  ]).run();
  return db;
}
