import { describe, expect, test } from "vitest";
import { buildBoard, candidateFor, headerLine, safeBatch, summarize, type ContainerRow, type EventRow, type RequestRow, type AnalysisRow } from "@/lib/candidates";

const now = new Date("2026-11-29T15:00:00Z");
const daysAgo = (n: number, h = 0) => new Date(now.getTime() - n * 86_400_000 - h * 3_600_000);
const ctr = (o: Partial<ContainerRow> & { name: string; repo: string }): ContainerRow => ({
  image: `${o.repo}:${o.tag ?? "latest"}`, tag: "latest", tagKind: "floating", version: null, digest: "sha256:old",
  notesRepo: null, project: o.name, composeService: o.name, updatable: true, notUpdatableReason: null, refreshedAt: daysAgo(0, 0), ...o,
});
let id = 0;
const ev = (image: string, digest: string, receivedAt: Date, status = "update", supersededBy: number | null = null): EventRow => ({ id: ++id, image, digest, receivedAt, status, supersededBy });

describe("candidates", () => {
  test("C20 matches notices to containers by repo", () => {
    const traefik = ctr({ name: "traefik", repo: "traefik" });
    const immich = ctr({ name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tag: "v3.4.2", tagKind: "fixed", version: "v3.4.2" });
    const events = [
      ev("docker.io/library/traefik:latest", "sha256:new", daysAgo(1)),
      ev("ghcr.io/immich-app/immich-server:v3.5.0", "sha256:i", daysAgo(1), "new"),
      ev("docker.io/library/nginx:alpine", "sha256:n", daysAgo(1)),
    ];
    expect(candidateFor(traefik, events, now)?.to).toBe("latest");
    expect(candidateFor(immich, events, now)?.to).toBe("v3.5.0");
    const board = buildBoard([traefik, immich], events, [], [], now);
    expect(board.pending.map((r) => r.primary.name).sort()).toEqual(["immich_server", "traefik"]);
  });

  test("C21 floating candidate from a new digest", () => {
    const sonarr = ctr({ name: "sonarr", repo: "lscr.io/linuxserver/sonarr", version: "4.0.15", digest: "sha256:aaa" });
    const same = candidateFor(sonarr, [ev("lscr.io/linuxserver/sonarr:latest", "sha256:aaa", daysAgo(2))], now);
    expect(same).toBeNull();
    const c = candidateFor(sonarr, [ev("lscr.io/linuxserver/sonarr:latest", "sha256:bbbbbbbbbbbbbbbb", daysAgo(2))], now)!;
    expect(`${c.from} → ${c.to}`).toBe("4.0.15 → latest");
    expect(c.toVersion).toBe("digest:bbbbbbbbbbbb");
    // AD-006: once analysed, the row names the newest release read, in the installed version's style
    const events = [ev("lscr.io/linuxserver/sonarr:latest", "sha256:bbbbbbbbbbbbbbbb", daysAgo(2))];
    const an = (releases: string[], from = "4.0.15"): AnalysisRow => ({ id: 1, notesRepo: "Sonarr/Sonarr", fromVersion: from, toVersion: "digest:bbbbbbbbbbbb", verdict: "safe", reason: null, excerpt: null, summary: null, releases: JSON.stringify(releases) });
    const row = (a: AnalysisRow[], c = { ...sonarr, notesRepo: "Sonarr/Sonarr" }) => buildBoard([c], events, a, [], now).pending[0].candidate;
    expect(row([an(["4.0.16"])]).to).toBe("4.0.16");
    expect(row([an(["v4.0.17", "v4.0.16"])]).to).toBe("4.0.17");
    expect(row([an(["v4.0.17"], "v4.0.15")], { ...sonarr, notesRepo: "Sonarr/Sonarr", version: "v4.0.15" }).to).toBe("v4.0.17");
    expect(row([]).to).toBe("latest");
    expect(row([an([])]).to).toBe("latest");
  });

  test("C22 fixed candidate is the highest newer semver", () => {
    const immich = ctr({ name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tag: "v3.4.2", tagKind: "fixed", version: "v3.4.2" });
    const img = (t: string) => `ghcr.io/immich-app/immich-server:${t}`;
    expect(candidateFor(immich, [ev(img("v3.4.3"), "a", daysAgo(3), "new"), ev(img("v3.5.0"), "b", daysAgo(1), "new")], now)?.to).toBe("v3.5.0");
    expect(candidateFor(immich, [ev(img("v3.4.1"), "c", daysAgo(1), "new")], now)).toBeNull();
    expect(candidateFor(immich, [ev(img("v3.5.0-rc.1"), "d", daysAgo(1), "new")], now)).toBeNull();
    // a superseded notice is no longer a candidate
    expect(candidateFor(immich, [ev(img("v3.4.3"), "e", daysAgo(3), "new", 99)], now)).toBeNull();
  });

  test("C23 orders pending by days behind", () => {
    const a = ctr({ name: "radarr", repo: "radarr" });
    const b = ctr({ name: "gluetun", repo: "qmcgaw/gluetun" });
    const c = ctr({ name: "bazarr", repo: "bazarr" });
    const d = ctr({ name: "autobrr", repo: "autobrr" });
    const events = [ev("radarr:latest", "n1", daysAgo(3, 2)), ev("qmcgaw/gluetun:latest", "n2", daysAgo(22)), ev("qmcgaw/gluetun:latest", "n3", daysAgo(1)), ev("bazarr:latest", "n4", daysAgo(3, 5)), ev("autobrr:latest", "n5", daysAgo(0, 2))];
    const board = buildBoard([a, b, c, d], events, [], [], now);
    expect(board.pending.map((r) => [r.primary.name, r.candidate.daysBehind])).toEqual([["gluetun", 22], ["bazarr", 3], ["radarr", 3], ["autobrr", 0]]);
    // ties go by container name even when the titles sort the other way
    const zeta = ctr({ name: "zeta", repo: "zeta", notesRepo: "x/alpha" });
    const beta = ctr({ name: "beta", repo: "beta" });
    const tie = buildBoard([zeta, beta], [ev("zeta:latest", "z", daysAgo(3)), ev("beta:latest", "y", daysAgo(3))], [], [], now);
    expect(tie.pending.map((r) => r.primary.name)).toEqual(["beta", "zeta"]);
  });

  test("C24 computes the counters", () => {
    const rows = ["immich_server", "gluetun", "sonarr", "streamystats", "qbittorrent"].map((n) => ctr({ name: n, repo: n }));
    const pg = ctr({ name: "planilha-db", repo: "postgres", tag: "17-alpine", updatable: false, notUpdatableReason: "database" });
    const events = [...rows.map((r, i) => ev(`${r.repo}:latest`, `x${i}`, daysAgo(r.name === "gluetun" ? 22 : 2))), ev("postgres:17-alpine", "p", daysAgo(1))];
    const analyses: AnalysisRow[] = [{ id: 1, notesRepo: null, fromVersion: null, toVersion: "digest:x0", verdict: "breaking", reason: null, excerpt: "x", summary: null, releases: null }];
    const req = (i: number, container: string, status: string, outcome: string | null): RequestRow => ({ id: i, container, status, outcome, detail: null, backup: null, requestedAt: now, finishedAt: null });
    const requests = [req(1, "streamystats", "running", null), req(2, "qbittorrent", "done", "rolled_back"), req(3, "sonarr", "done", "updated")];
    const board = buildBoard([...rows, pg], events, analyses, requests, now);
    expect(board.noticeOnly.map((r) => r.primary.name)).toEqual(["planilha-db"]);
    const s = summarize(board);
    expect(s).toMatchObject({ pending: 5, updatable_now: 4, breaking: 1, oldest_days: 22, oldest_container: "gluetun", attention: 1, breakingNames: ["Immich Server"] });
    expect(s.attentionNote).toBe("Qbittorrent voltou à versão anterior");
  });

  test("C25 drops the candidate once installed", () => {
    const img = (t: string) => `ghcr.io/immich-app/immich-server:${t}`;
    const after = ctr({ name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tag: "v3.5.0", tagKind: "fixed", version: "v3.5.0" });
    expect(candidateFor(after, [ev(img("v3.5.0"), "b", daysAgo(1), "new")], now)).toBeNull();
    const sonarr = ctr({ name: "sonarr", repo: "sonarr", digest: "sha256:new" });
    expect(candidateFor(sonarr, [ev("sonarr:latest", "sha256:mid", daysAgo(3)), ev("sonarr:latest", "sha256:new", daysAgo(1))], now)).toBeNull();
  });

  test("C14 formats the header line", () => {
    const c = [ctr({ name: "a", repo: "a", refreshedAt: new Date(now.getTime() - 12 * 60_000) })];
    const r = (outcome: string | null, at: Date) => ({ id: 1, container: "a", status: "done", outcome, detail: null, backup: null, requestedAt: at, finishedAt: null });
    // 02:30Z on the 29th is still the 28th in São Paulo
    const reqs = [r("updated", now), r("rolled_back", now), r("refused", now), r("updated", new Date("2026-11-29T02:30:00Z")), r(null, now)];
    expect(headerLine(c, reqs, now)).toBe("Inventário atualizado há 12 min · 3 atualizações hoje");
  });

  test("C53 summary matches the counters", () => {
    const empty = summarize(buildBoard([], [], [], [], now));
    expect({ pending: empty.pending, updatable_now: empty.updatable_now, breaking: empty.breaking, oldest_days: empty.oldest_days, oldest_container: empty.oldest_container, attention: empty.attention }).toEqual({
      pending: 0, updatable_now: 0, breaking: 0, oldest_days: 0, oldest_container: null, attention: 0,
    });
  });
});

test("C59 picks the safe rows for the batch button", () => {
  const names = ["safe", "busy", "failed", "breaking", "unknown"];
  const cs = names.map((n) => ctr({ name: n, repo: n, notesRepo: `o/${n}`, version: "1.0.0" }));
  const events = names.map((n) => ev(`docker.io/library/${n}:latest`, `sha256:${n}-new`, daysAgo(1)));
  const verdict: Record<string, string> = { safe: "safe", busy: "safe", failed: "safe", breaking: "breaking", unknown: "unknown" };
  const analyses: AnalysisRow[] = names.map((n, i) => ({ id: 100 + i, notesRepo: `o/${n}`, fromVersion: "1.0.0", toVersion: `digest:${n}-new`.slice(0, 19), verdict: verdict[n], reason: null, excerpt: null, summary: null, releases: null }));
  const req = (container: string, status: string, outcome: string | null): RequestRow => ({ id: ++id, container, status, outcome, detail: null, requestedAt: now } as RequestRow);
  const board = buildBoard(cs, events, analyses, [req("busy", "queued", null), req("failed", "done", "rolled_back")], now);
  expect(board.pending.map((r) => r.analysis?.verdict).filter(Boolean)).toHaveLength(5);
  expect(safeBatch(board)).toEqual(["safe"]);
});
