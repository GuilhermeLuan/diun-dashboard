import { beforeEach, describe, expect, test } from "vitest";
import { updateEvent } from "@/lib/db";
import { ingestNotice } from "@/lib/diun";
import { addContainer, tempDb } from "../helpers/db";

const payload = { status: "update", image: "docker.io/library/traefik:latest", digest: "sha256:abc", created: "2026-11-28T10:00:00Z", platform: "linux/amd64", metadata: {} };

describe("diun webhook", () => {
  beforeEach(() => { process.env.DIUN_WEBHOOK_SECRET = "s3cret"; });

  test("C17 stores a notice with the right secret", () => {
    const db = tempDb();
    addContainer(db, { name: "traefik", repo: "traefik" });
    expect(ingestNotice(db, "s3cret", payload)).toBe(204);
    const rows = db.select().from(updateEvent).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "update", image: payload.image, digest: "sha256:abc", containerName: "traefik" });
    expect(rows[0].created?.toISOString()).toBe("2026-11-28T10:00:00.000Z");
  });

  test("C18 rejects a wrong or missing secret", () => {
    const db = tempDb();
    expect(ingestNotice(db, "nope", payload)).toBe(401);
    expect(ingestNotice(db, null, payload)).toBe(401);
    expect(ingestNotice(db, "", payload)).toBe(401);
    delete process.env.DIUN_WEBHOOK_SECRET;
    expect(ingestNotice(db, "", payload)).toBe(401);
    expect(db.select().from(updateEvent).all()).toHaveLength(0);
  });

  test("C19 ignores a repeated notice", () => {
    const db = tempDb();
    expect(ingestNotice(db, "s3cret", payload)).toBe(204);
    expect(ingestNotice(db, "s3cret", payload)).toBe(204);
    expect(db.select().from(updateEvent).all()).toHaveLength(1);
  });
});

describe("diun webhook matching", () => {
  beforeEach(() => { process.env.DIUN_WEBHOOK_SECRET = "s3cret"; });

  test("C20 matches notices to containers by repo", () => {
    const db = tempDb();
    addContainer(db, { name: "traefik", repo: "traefik" });
    addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tagKind: "fixed", version: "v3.4.2" });
    ingestNotice(db, "s3cret", payload);
    ingestNotice(db, "s3cret", { ...payload, status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:i" });
    ingestNotice(db, "s3cret", { ...payload, image: "docker.io/library/nginx:alpine", digest: "sha256:n" });
    const by = Object.fromEntries(db.select().from(updateEvent).all().map((e) => [e.image, e.containerName]));
    expect(by).toEqual({ "docker.io/library/traefik:latest": "traefik", "ghcr.io/immich-app/immich-server:v3.5.0": "immich_server", "docker.io/library/nginx:alpine": null });
  });

  test("C22 fixed candidate is the highest newer semver", () => {
    const db = tempDb();
    addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tagKind: "fixed", version: "v3.4.2" });
    const img = (t: string, d: string) => ({ ...payload, status: "new", image: `ghcr.io/immich-app/immich-server:${t}`, digest: d });
    ingestNotice(db, "s3cret", img("v3.4.3", "sha256:a"));
    ingestNotice(db, "s3cret", img("v3.5.0", "sha256:b"));
    const rows = db.select().from(updateEvent).all();
    const v350 = rows.find((r) => r.image.endsWith("v3.5.0"))!;
    expect(rows.find((r) => r.image.endsWith("v3.4.3"))!.supersededBy).toBe(v350.id);
    expect(v350.supersededBy).toBeNull();
  });
});
