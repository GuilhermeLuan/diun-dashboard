import { describe, expect, test } from "vitest";
import { compareVersions, notesRepoFor, parseVersion, resolveVersion, safeNotesRepo, splitImage, tagKind, updatability, sharedPrefix } from "@/lib/versions";

describe("versions", () => {
  test("C9 resolves version in order", async () => {
    expect(await resolveVersion({ tag: "v3.4.2", labels: { "org.opencontainers.image.version": "x" } })).toEqual({ version: "v3.4.2", source: "tag" });
    expect(await resolveVersion({ tag: "latest", labels: { "org.opencontainers.image.version": "v1.90.0" } })).toEqual({ version: "v1.90.0", source: "label" });
    expect(await resolveVersion({ tag: "latest", labels: { build_version: "5.1.2" } })).toEqual({ version: "5.1.2", source: "label" });
    // bentopdf: its label is the nginx base image, so it is ignored and the probe wins
    expect(
      await resolveVersion({ tag: "latest", labels: { "org.opencontainers.image.version": "1.27" }, labelsIgnored: true, probe: async () => ({ version: "2.0.1", source: "package" }) }),
    ).toEqual({ version: "2.0.1", source: "package" });
    expect(await resolveVersion({ tag: "latest", labels: {}, probe: async () => null, digestTag: async () => "v2.9.0" })).toEqual({ version: "v2.9.0", source: "digest" });
    expect(await resolveVersion({ tag: "latest", labels: { "org.opencontainers.image.version": "latest" }, probe: async () => null, digestTag: async () => null })).toEqual({ version: null, source: null });
    // uptime-kuma:2 is not a fixed version, so it falls through to the probe
    expect(await resolveVersion({ tag: "2", labels: {}, probe: async () => ({ version: "2.0.1", source: "package" }) })).toEqual({ version: "2.0.1", source: "package" });
  });

  test("C10 classifies tag kind", () => {
    expect(tagKind("v3.4.2", true)).toBe("fixed");
    expect(tagKind("17-alpine", true)).toBe("floating");
    expect(tagKind("2", true)).toBe("floating");
    expect(tagKind("pg18", true)).toBe("floating");
    for (const t of ["latest", "develop", "stable", "sts", "main", "master", "nightly", "edge"]) expect(tagKind(t, true)).toBe("floating");
    expect(tagKind("14-vectorchord0.4.3-pgvectors0.2.0", true)).toBe("fixed");
    expect(tagKind("latest", false)).toBe("local-build");
    expect(splitImage("docker.io/library/traefik:latest")).toEqual({ repo: "traefik", tag: "latest" });
    expect(splitImage("ghcr.io/immich-app/immich-server:v3.5.0")).toEqual({ repo: "ghcr.io/immich-app/immich-server", tag: "v3.5.0" });
    expect(splitImage("localhost:5000/app")).toEqual({ repo: "localhost:5000/app", tag: "latest" });
  });

  test("C11 sanitises notes repo", () => {
    expect(safeNotesRepo("https://github.com/autobrr/autobrr.git")).toBe("autobrr/autobrr");
    expect(safeNotesRepo("https://evil.example/x")).toBeNull();
    expect(safeNotesRepo("a/../b")).toBeNull();
    expect(safeNotesRepo(undefined)).toBeNull();
    expect(notesRepoFor("traefik", { "org.opencontainers.image.source": "https://github.com/other/x" }, { traefik: "traefik/traefik" })).toBe("traefik/traefik");
    expect(notesRepoFor("ghcr.io/x/y", { "org.opencontainers.image.source": "https://github.com/x/y" }, {})).toBe("x/y");
  });

  test("C12 decides updatability", () => {
    const base = { tagKind: "floating" as const, project: "p", projectDir: "/home/guilherme/p", selfProject: "diun-dashboard" };
    expect(updatability({ ...base, repo: "pgvector/pgvector" })).toEqual({ updatable: false, reason: "database" });
    expect(updatability({ ...base, repo: "ghcr.io/ferretdb/postgres-documentdb" })).toEqual({ updatable: false, reason: "database" });
    expect(updatability({ ...base, repo: "valkey/valkey" })).toEqual({ updatable: false, reason: "database" });
    expect(updatability({ ...base, repo: "securo-backend", tagKind: "local-build" })).toEqual({ updatable: false, reason: "local-build" });
    expect(updatability({ ...base, repo: "ghcr.io/x/diun-dashboard", project: "diun-dashboard" })).toEqual({ updatable: false, reason: "self" });
    expect(updatability({ ...base, repo: "nginx", projectDir: null })).toEqual({ updatable: false, reason: "no_compose" });
    expect(updatability({ ...base, repo: "traefik" })).toEqual({ updatable: true, reason: null });
  });
});

test("C11 sanitises notes repo", () => {
  // the plan allows `.` on both sides of the slash
  expect(safeNotesRepo("https://github.com/my.org/repo")).toBe("my.org/repo");
  expect(safeNotesRepo("a/../b")).toBeNull();
});

test("C42 selects the release range", () => {
  // LinuxServer, four-part and qBittorrent versions compare like the GitHub tags they come from
  expect(parseVersion("6.4.4.10685-ls321")).toEqual([6, 4, 4, 10685]);
  expect(parseVersion("v1.6.2-ls368")).toEqual([1, 6, 2, 0]);
  expect(parseVersion("5.3.0_v2.1.2-ls484")).toEqual([5, 3, 0, 0]);
  expect(parseVersion("release-5.3.1")).toEqual([5, 3, 1, 0]);
  expect(parseVersion("v3.5.0-rc.1")).toBeNull();
  expect(parseVersion("845243d")).toBeNull();
  expect(compareVersions("v6.4.5.10700", "6.4.4.10685-ls321")).toBeGreaterThan(0);
  expect(compareVersions("v6.4.4.10685", "6.4.4.10685-ls321")).toBe(0);
  expect(compareVersions("release-5.3.1", "5.3.0_v2.1.2-ls484")).toBeGreaterThan(0);
});

test("C11 sanitises notes repo", () => {
  // ghcr.io/<owner>/<name> without a source label maps to that GitHub repo; deeper paths do not
  expect(notesRepoFor("ghcr.io/alexta69/metube", {}, {})).toBe("alexta69/metube");
  expect(notesRepoFor("ghcr.io/a/b/c", {}, {})).toBeNull();
  expect(notesRepoFor("ghcr.io/alexta69/metube", { "org.opencontainers.image.source": "https://github.com/x/y" }, {})).toBe("x/y");
});

test("sharedPrefix mutes the common segments and never the whole target", () => {
  expect([sharedPrefix("5.1.2", "5.1.3"), sharedPrefix("v3.4.2", "v3.5.0"), sharedPrefix("5.26.2", "5.27.0"), sharedPrefix("2.0.1", "2"), sharedPrefix("e524bca", "latest"), sharedPrefix("1.2", "1.2")]).toEqual(["5.1.", "v3.", "5.", "", "", "1."]);
});
