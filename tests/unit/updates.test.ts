import { describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { updateRequest } from "@/lib/db";
import { requestUpdate } from "@/lib/updates";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-11-29T15:00:00Z");

describe("update requests", () => {
  test("C27 refuses a non-updatable container", () => {
    const db = tempDb();
    addContainer(db, { name: "planilha-db", repo: "postgres", updatable: false, notUpdatableReason: "database" });
    for (const name of ["planilha-db", "nope", 42]) {
      const r = requestUpdate(db, name, "g@x", {}, now);
      expect(r.status).toBe(422);
      expect(r.body).toEqual({ error: "not_updatable", message: "Este container não pode ser atualizado pelo dashboard." });
    }
    expect(db.select().from(updateRequest).all()).toHaveLength(0);
  });

  test("C28 refuses a second request for the same unit", () => {
    const db = tempDb();
    addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", notesRepo: "immich-app/immich" });
    addContainer(db, { name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", project: "immich", notesRepo: "immich-app/immich" });
    addContainer(db, { name: "sonarr", repo: "sonarr" });
    const first = requestUpdate(db, "immich_server", "g@x", {}, now);
    expect(first.status).toBe(202);
    const second = requestUpdate(db, "immich_machine_learning", "g@x", {}, now);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ error: "already_queued", request: { id: (first.body as { id: number }).id, container: "immich_server", status: "queued" } });
    db.update(updateRequest).set({ status: "running" }).run();
    expect(requestUpdate(db, "immich_server", "g@x", {}, now).status).toBe(409);
    expect(requestUpdate(db, "sonarr", "g@x", {}, now).status).toBe(202);
    expect(db.select().from(updateRequest).all()).toHaveLength(2);
  });

  test("C29 enforces the daily limit in sao paulo time", () => {
    const db = tempDb();
    for (let i = 0; i < 12; i++) addContainer(db, { name: `app${i}`, repo: `app${i}` });
    // a request at 02:00Z belongs to the previous São Paulo day and does not count
    db.insert(updateRequest).values({ container: "app11", requestedBy: "g", status: "done", outcome: "updated", requestedAt: new Date("2026-11-29T02:00:00Z") }).run();
    db.insert(updateRequest).values({ container: "app11", requestedBy: "g", status: "refused", outcome: "refused", requestedAt: now }).run();
    for (let i = 0; i < 10; i++) {
      const r = requestUpdate(db, `app${i}`, "g@x", {}, now);
      expect(r.status).toBe(202);
      db.update(updateRequest).set({ status: "done", outcome: "updated" }).where(eq(updateRequest.status, "queued")).run();
    }
    const over = requestUpdate(db, "app10", "g@x", {}, now);
    expect(over).toEqual({ status: 429, body: { error: "daily_limit", message: "Limite diário de atualizações atingido." } });
    const last = db.select().from(updateRequest).all().at(-1)!;
    expect(last).toMatchObject({ container: "app10", status: "refused", outcome: "refused" });
    expect(requestUpdate(db, "app10", "g@x", {}, new Date("2026-11-30T03:30:00Z")).status).toBe(202);
  });

  test("C48 a breaking verdict does not refuse", () => {
    const db = tempDb();
    addContainer(db, { name: "immich_server", repo: "immich" });
    expect(requestUpdate(db, "immich_server", "g@x", { analysisId: 7 }, now).status).toBe(202);
  });

  test("C49 stores the confirmed analysis id", () => {
    const db = tempDb();
    addContainer(db, { name: "immich_server", repo: "immich", version: "v3.4.2" });
    requestUpdate(db, "immich_server", "g@x", { analysisId: 7, targetVersion: "v3.5.0" }, now);
    expect(db.select().from(updateRequest).get()).toMatchObject({ analysisId: 7, targetVersion: "v3.5.0", fromVersion: "v3.4.2", requestedBy: "g@x" });
  });
});
