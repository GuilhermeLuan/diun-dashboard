import { describe, expect, test } from "vitest";
import { archiveName, archivesToPrune, backupSources, editComposeTags, resolveUnit, type ContainerInfo } from "@/runner/unit";

const ci = (name: string, project: string, service: string, notesRepo: string | null, extra: Partial<ContainerInfo> = {}): ContainerInfo => ({
  id: `id-${name}`, name, image: `${name}:latest`, imageId: `sha256:${name}`, notesRepo, networkMode: "bridge", mounts: [],
  labels: { "com.docker.compose.project": project, "com.docker.compose.service": service, "com.docker.compose.project.working_dir": `/home/guilherme/${project}`, "com.docker.compose.project.config_files": `/home/guilherme/${project}/docker-compose.yml` },
  ...extra,
});

const all = [
  ci("immich_server", "immich", "immich-server", "immich-app/immich"),
  ci("immich_machine_learning", "immich", "immich-machine-learning", "immich-app/immich"),
  ci("immich_postgres", "immich", "database", null),
  ci("gluetun", "qbittorrent", "gluetun", "qdm12/gluetun"),
  ci("qbittorrent", "qbittorrent", "qbittorrent", "qbittorrent/qBittorrent", { networkMode: "service:gluetun" }),
  ci("sonarr", "arr-stack", "sonarr", "Sonarr/Sonarr"),
  ci("radarr", "arr-stack", "radarr", "Radarr/Radarr"),
];

describe("update unit", () => {
  test("C31 resolves the update unit", () => {
    const immich = resolveUnit(all, "immich_server")!;
    expect(immich.services.sort()).toEqual(["immich-machine-learning", "immich-server"]);
    expect(immich.dependents).toEqual([]);
    const gluetun = resolveUnit(all, "gluetun")!;
    expect(gluetun.services).toEqual(["gluetun"]);
    expect(gluetun.dependents).toEqual(["qbittorrent"]);
    const sonarr = resolveUnit(all, "sonarr")!;
    expect(sonarr.services).toEqual(["sonarr"]);
    expect(sonarr.dir).toBe("/home/guilherme/arr-stack");
    expect(resolveUnit(all, "missing")).toBeNull();
    // a container whose network mode names the container id is also attached
    const byId = [...all.slice(0, 3), ci("sidecar", "immich", "sidecar", null, { networkMode: "container:id-immich_server" })];
    expect(resolveUnit(byId, "immich_server")!.dependents).toEqual(["sidecar"]);
  });

  test("C34 selects backup mounts inside the project", () => {
    const sonarr = ci("sonarr", "arr-stack", "sonarr", "Sonarr/Sonarr", {
      mounts: [
        { type: "bind", source: "/home/guilherme/arr-stack/config", destination: "/config" },
        { type: "bind", source: "/srv/media", destination: "/tv" },
        { type: "bind", source: "/home/guilherme/arr-stack-other/x", destination: "/x" },
        { type: "volume", source: "/var/lib/docker/volumes/arr_db/_data", destination: "/db", name: "arr_db" },
      ],
    });
    expect(backupSources(resolveUnit([sonarr], "sonarr")!)).toEqual(["/home/guilherme/arr-stack/config", "volume:arr_db"]);
  });

  test("C34 names the archive and keeps two", () => {
    expect(archiveName("qbittorrent", new Date("2026-11-29T17:32:05Z"))).toBe("qbittorrent-20261129-143205.tar.gz");
    const files = ["sonarr-20261101-100000.tar.gz", "sonarr-20261102-100000.tar.gz", "sonarr-20261103-100000.tar.gz", "sonarr-extra-20261101-100000.tar.gz", "radarr-20261101-100000.tar.gz"];
    expect(archivesToPrune(files, "sonarr")).toEqual(["sonarr-20261101-100000.tar.gz"]);
  });

  test("C32 edits only the unit image tags and keeps a copy", () => {
    const text = `# immich\nservices:\n  immich-server:\n    image: ghcr.io/immich-app/immich-server:v3.4.2 # pinned\n    env_file: .env\n  immich-machine-learning:\n    image: ghcr.io/immich-app/immich-machine-learning:v3.4.2\n  database:\n    image: ghcr.io/immich-app/postgres:14-vectorchord0.4.3\n`;
    const out = editComposeTags(text, ["immich-server", "immich-machine-learning"], "v3.5.0");
    expect(out).toBe(text.replaceAll("immich-server:v3.4.2", "immich-server:v3.5.0").replace("immich-machine-learning:v3.4.2", "immich-machine-learning:v3.5.0"));
    expect(editComposeTags("services:\n  a:\n    image: localhost:5000/app\n", ["a"], "1.2.0")).toBe("services:\n  a:\n    image: localhost:5000/app:1.2.0\n");
  });
});

import { backupArgs } from "@/runner/docker";

test("C34 archives with mode 600 into the backup dir", () => {
  const { measure, archive } = backupArgs(["/home/guilherme/arr-stack/config", "volume:arr_db"], "/home/guilherme/diun-dashboard/backups/sonarr-20261129-120000.tar.gz");
  expect(measure).toEqual(["run", "--rm", "--network", "none", "-v", "/home/guilherme/arr-stack/config:/in/p0:ro", "-v", "arr_db:/in/v1:ro", "alpine:3.20", "du", "-sm", "/in"]);
  expect(archive).toContain("/home/guilherme/diun-dashboard/backups:/out");
  expect(archive.at(-2)).toContain('chmod 600 "/out/$0"');
  expect(archive.at(-1)).toBe("sonarr-20261129-120000.tar.gz");
});

test("C32 edits only the unit image tags and keeps a copy", () => {
  const text = "services:\n  immich-server:\n    image: ghcr.io/immich-app/immich-server:${IMMICH_VERSION:-release}\n";
  expect(() => editComposeTags(text, ["immich-server"], "v3.5.0")).toThrow(/vem de uma variável/);
});
