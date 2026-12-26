import { container, openDb, releaseAnalysis, updateEvent, updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";

const DAY = 86_400_000;

/** `daysAgo` days before today in São Paulo, at `h:m` São Paulo time (UTC-3). */
function spAt(daysAgo: number, h: number, m: number) {
  const [y, mo, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d - daysAgo, h + 3, m));
}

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
    c("planilha-db", "postgres", { tag: "17-alpine", updatable: false, notUpdatableReason: "database", project: "rea-planilha-do-breno", composeService: "postgres", digest: "sha256:f9cf3e1a2b7c" }),
    c("prowlarr", "lscr.io/linuxserver/prowlarr", { version: "1.38", versionSource: "label", notesRepo: "Prowlarr/Prowlarr", project: "arr-stack" }),
    c("papra", "ghcr.io/papra-hq/papra", { version: "0.9.1", versionSource: "label", notesRepo: "papra-hq/papra" }),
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
  const an = (notesRepo: string | null, fromVersion: string | null, toVersion: string, verdict: string, x: Partial<typeof releaseAnalysis.$inferInsert> = {}) => ({ notesRepo, fromVersion, toVersion, verdict, analysedAt: new Date(now), ...x });
  const rel = (...tags: string[]) => JSON.stringify(tags);
  const analyses = db.insert(releaseAnalysis).values([
    an("immich-app/immich", "v3.4.2", "v3.5.0", "breaking", {
      excerpt: "BREAKING: DB_HOSTNAME, DB_USERNAME, DB_PASSWORD and DB_DATABASE_NAME have been renamed to IMMICH_DB_*. Update your .env before upgrading.",
      summary: "As variáveis DB_* foram renomeadas para IMMICH_DB_*; sem ajustar o .env o servidor não sobe.",
      releases: rel("v3.5.0", "v3.4.4", "v3.4.3"),
    }),
    an("qdm12/gluetun", "e524bca (2026-11-07)", "digest:gluetun-new", "unknown", { reason: "no_commits", releases: "[]" }),
    an("Sonarr/Sonarr", "4.0.15", "digest:sonarr-new", "safe", { summary: "Correções em indexadores e na fila de downloads. Nada de configuração muda.", releases: rel("4.0.16") }),
    an("traefik/traefik", "3.6.1", "digest:traefik-new", "safe", { summary: "Correção de segurança no roteamento HTTP/3.", releases: rel("v3.6.2") }),
    an("Radarr/Radarr", "5.26.2", "digest:radarr-new", "safe", { summary: "Novo filtro de idioma e correções de UI.", releases: rel("5.27.0") }),
    an("fredrikburmester/streamystats", "2.9.0", "digest:stream-new", "safe", { summary: "Melhorias no job server.", releases: rel("2.10.0") }),
    an("qbittorrent/qBittorrent", "5.1.2", "digest:qbit-new", "safe", { summary: "Correções de estabilidade.", releases: rel("5.1.3") }),
    an(null, null, "digest:pg-new", "unknown", { reason: "no_notes_repo" }),
    // ranges of finished requests, for the history's versions
    an("Sonarr/Sonarr", "4.0.14", "digest:sonarr-old", "safe", { releases: rel("4.0.15") }),
    an("louislam/uptime-kuma", "2.0.0", "digest:kuma-old", "safe", { releases: rel("2.0.1") }),
    an("Prowlarr/Prowlarr", "1.37", "digest:prowlarr-old", "safe", { releases: rel("1.38") }),
    an("papra-hq/papra", "0.9.1", "digest:papra-old", "safe", { releases: rel("0.9.2") }),
  ]).returning().all();
  const aid = (notesRepo: string, from: string) => analyses.find((a) => a.notesRepo === notesRepo && a.fromVersion === from)!.id;
  const rq = (container: string, status: string, outcome: string | null, requestedAt: Date, x: Partial<typeof updateRequest.$inferInsert> = {}) => ({ container, status, outcome, requestedAt, finishedAt: status === "done" ? requestedAt : null, requestedBy: E2E_ENV.ADMIN_EMAIL, ...x });
  db.insert(updateRequest).values([
    rq("papra", "done", "backup_failed", spAt(2, 8, 15), { fromVersion: "0.9.1", analysisId: aid("papra-hq/papra", "0.9.1"), detail: "Backup de 2.4 GB passa do limite de 2 GB; nada mudou." }),
    rq("prowlarr", "done", "no_update", spAt(1, 18, 2), { fromVersion: "1.37", analysisId: aid("Prowlarr/Prowlarr", "1.37"), detail: "O pull não trouxe imagem nova." }),
    rq("uptime-kuma", "done", "refused", spAt(1, 22, 10), { fromVersion: "2.0.0", analysisId: aid("louislam/uptime-kuma", "2.0.0"), detail: "Limite diário de atualizações atingido." }),
    rq("sonarr", "done", "updated", spAt(0, 11, 5), { fromVersion: "4.0.14", analysisId: aid("Sonarr/Sonarr", "4.0.14"), backup: "/home/guilherme/diun-dashboard/backups/sonarr-20261129-110500.tar.gz" }),
    rq("qbittorrent", "done", "rolled_back", spAt(0, 14, 32), { fromVersion: "5.1.2", analysisId: aid("qbittorrent/qBittorrent", "5.1.2"), backup: "/home/guilherme/diun-dashboard/backups/qbittorrent-20261129-143200.tar.gz", detail: "A nova imagem falhou no health check; a versão anterior está rodando. Backup: qbittorrent-20261129-143200.tar.gz" }),
    rq("streamystats-nextjs-app-1", "running", null, new Date(now - 60_000), { fromVersion: "2.9.0", startedAt: new Date(now - 50_000) }),
  ]).run();
  return db;
}
