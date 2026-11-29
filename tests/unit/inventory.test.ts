import { describe, expect, test } from "vitest";
import { container } from "@/lib/db";
import { runInventory, type InventoryReader, type RawContainer } from "@/runner/inventory";
import { addContainer, tempDb } from "../helpers/db";

const raw = (o: Partial<RawContainer> & { name: string; image: string }): RawContainer => ({
  id: o.name, imageId: `sha256:${o.name}`, env: {}, imageLabels: {}, repoDigests: [`${o.image.split(":")[0]}@sha256:${o.name}d`],
  labels: { "com.docker.compose.project": o.name, "com.docker.compose.service": o.name, "com.docker.compose.project.working_dir": `/home/guilherme/${o.name}` },
  ...o,
});

describe("inventory", () => {
  test("C8 inventory replaces container rows", async () => {
    const db = tempDb();
    addContainer(db, { name: "gone", repo: "gone" });
    const at = new Date("2026-11-29T15:00:00Z");
    const reader: InventoryReader = {
      running: async () => [
        raw({ name: "immich_server", image: "ghcr.io/immich-app/immich-server:v3.4.2" }),
        raw({ name: "autobrr", image: "ghcr.io/autobrr/autobrr:latest", imageLabels: { "org.opencontainers.image.version": "v1.90.0", "org.opencontainers.image.source": "https://github.com/autobrr/autobrr" } }),
        raw({ name: "securo-backend-1", image: "securo-backend", repoDigests: [] }),
        raw({ name: "diun-dashboard-runner-1", image: "ghcr.io/guilhermeluan/diun-dashboard:main", labels: { "com.docker.compose.project": "diun-dashboard", "com.docker.compose.project.working_dir": "/home/guilherme/diun-dashboard" } }),
      ],
      probe: async () => null,
      digestTag: async () => null,
    };
    expect(await runInventory(db, reader, { upstreams: { "ghcr.io/immich-app/immich-server": "immich-app/immich" }, selfProject: "diun-dashboard" }, at)).toBe(4);
    const rows = db.select().from(container).all();
    expect(rows.map((r) => r.name).sort()).toEqual(["autobrr", "diun-dashboard-runner-1", "immich_server", "securo-backend-1"]);
    expect(rows.every((r) => r.refreshedAt.getTime() === at.getTime())).toBe(true);
    const by = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(by.immich_server).toMatchObject({ tagKind: "fixed", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich", updatable: true, projectDir: "/home/guilherme/immich_server" });
    expect(by.autobrr).toMatchObject({ tagKind: "floating", version: "v1.90.0", versionSource: "label", notesRepo: "autobrr/autobrr" });
    expect(by["securo-backend-1"]).toMatchObject({ tagKind: "local-build", updatable: false, notUpdatableReason: "local-build" });
    expect(by["diun-dashboard-runner-1"]).toMatchObject({ updatable: false, notUpdatableReason: "self" });
  });
});

test("C9 resolves version in order", async () => {
  // bentopdf's version label is its nginx base, so the inventory skips it and asks the probe
  const db = tempDb();
  const reader: InventoryReader = {
    running: async () => [raw({ name: "bentopdf", image: "ghcr.io/alam00000/bentopdf:latest", imageLabels: { "org.opencontainers.image.version": "1.27.5" } })],
    probe: async () => ({ version: "2.0.1", source: "package" }),
    digestTag: async () => null,
  };
  await runInventory(db, reader, { upstreams: {}, selfProject: null });
  expect(db.select().from(container).get()).toMatchObject({ version: "2.0.1", versionSource: "package" });
});
