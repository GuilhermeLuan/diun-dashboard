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
