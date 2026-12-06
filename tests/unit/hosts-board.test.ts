import { describe, expect, test } from "vitest";
import { buildBoard, candidateFor, safeBatch, safeTargets, summarize, unitKey, type AnalysisRow, type ContainerRow, type EventRow, type RequestRow } from "@/lib/candidates";
import { container, host, updateEvent, updateRequest } from "@/lib/db";
import { requestRollback, requestUpdate } from "@/lib/updates";
import { dismissVersion, loadBoard } from "@/server/board";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-06T15:00:00Z");
const ctr = (o: Partial<ContainerRow> & { name: string; repo: string }): ContainerRow => ({
  image: `${o.repo}:${o.tag ?? "latest"}`, tag: "latest", tagKind: "floating", version: null, digest: "sha256:old", notesRepo: null, project: o.name, composeService: o.name,
  updatable: true, notUpdatableReason: null, refreshedAt: now, ...o,
});
let id = 0;
const ev = (image: string, digest: string, status = "update"): EventRow => ({ id: ++id, receivedAt: now, status, image, digest, supersededBy: null });
const safe = (notesRepo: string, from: string, toVersion: string): AnalysisRow => ({ id: ++id, notesRepo, fromVersion: from, toVersion, verdict: "safe", reason: null, excerpt: null, summary: "s", releases: null });
const hostRow = (name: string, reachable: boolean) => ({ name, reachable, checkedAt: new Date("2026-12-06T14:42:00Z") });
const req = (o: Partial<RequestRow> & { container: string }): RequestRow => ({ id: ++id, status: "done", outcome: "updated", detail: null, backup: null, requestedAt: now, finishedAt: now, ...o });

describe("rollback in the board", () => {
  test("[rh] C21: lists a unit with a rollback queued or running even with no candidate", () => {
    const bookorbit = ctr({ name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", tag: "v3.12.0", tagKind: "fixed", version: "v3.12.0", notesRepo: "bookorbit/bookorbit", project: "app-stack" });
    for (const status of ["queued", "running"]) {
      const board = buildBoard([bookorbit], [], [], [req({ container: "bookorbit", kind: "rollback", status, outcome: null, targetVersion: "v3.11.0" })], now);
      expect(board.pending).toHaveLength(1);
      expect(board.pending[0]).toMatchObject({ host: "init01", rollingBack: { from: "v3.12.0", to: "v3.11.0" }, updatable: true });
    }
    // a finished rollback leaves no row of its own
    expect(buildBoard([bookorbit], [], [], [req({ container: "bookorbit", kind: "rollback", outcome: "reverted", targetVersion: "v3.11.0" })], now).pending).toHaveLength(0);
  });

  test("[rh] C27: after reverted the undone version is a candidate again, fixed and floating", () => {
    const fixed = ctr({ name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", tag: "v3.11.0", tagKind: "fixed", version: "v3.11.0" });
    expect(candidateFor(fixed, [ev("ghcr.io/bookorbit/bookorbit:v3.12.0", "sha256:n", "new")], now)).toMatchObject({ from: "v3.11.0", to: "v3.12.0" });
    const floating = ctr({ name: "streamystats", repo: "ghcr.io/fredrikburmester/streamystats", digest: "sha256:old" });
    expect(candidateFor(floating, [ev("ghcr.io/fredrikburmester/streamystats:latest", "sha256:new")], now)).toMatchObject({ to: "latest" });
    // the offered version carries the verdict and the marks of its analysis
    const analysis: AnalysisRow = { id: ++id, notesRepo: null, fromVersion: "v3.11.0", toVersion: "v3.12.0", verdict: "breaking", reason: null, excerpt: "e", summary: "s", releases: null, security: true, securityExcerpt: "Fixes CVE-1 in the notes." };
    const row = buildBoard([{ ...fixed, notesRepo: "bookorbit/bookorbit" }], [ev("ghcr.io/bookorbit/bookorbit:v3.12.0", "sha256:n", "new")], [{ ...analysis, notesRepo: "bookorbit/bookorbit" }], [req({ container: "bookorbit", kind: "rollback", outcome: "reverted" })], now).pending[0];
    expect(row.lastRequest).toMatchObject({ outcome: "reverted" });
    expect(row.analysis).toMatchObject({ verdict: "breaking", security: true, securityExcerpt: "Fixes CVE-1 in the notes." });
  });
});

describe("hosts in the board", () => {
  const sonarr = ctr({ name: "sonarr", repo: "lscr.io/linuxserver/sonarr", version: "4.0.15", notesRepo: "Sonarr/Sonarr", project: "arr" });
  const remote = ctr({ host: "pc-console", name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", tag: "v3.4.2-cuda", tagKind: "fixed", version: "v3.4.2-cuda", notesRepo: "immich-app/immich", project: "immich_remote_ml" });
  const events = [ev("lscr.io/linuxserver/sonarr:latest", "sha256:s"), ev("ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", "sha256:m", "new")];
  const analyses = [safe("Sonarr/Sonarr", "4.0.15", "digest:s"), safe("immich-app/immich", "v3.4.2-cuda", "v3.5.0-cuda")];

  test("[rh] C48: updatable_now and the safe batch skip rows of an unreachable host", () => {
    const up = buildBoard([sonarr, remote], events, analyses, [], now, [hostRow("init01", true), hostRow("pc-console", true)]);
    expect(summarize(up).updatable_now).toBe(2);
    expect(safeTargets(up)).toEqual(expect.arrayContaining([{ container: "sonarr", host: "init01" }, { container: "immich_machine_learning", host: "pc-console" }]));
    const down = buildBoard([sonarr, remote], events, analyses, [], now, [hostRow("init01", true), hostRow("pc-console", false)]);
    const rowOf = down.pending.find((r) => r.host === "pc-console")!;
    expect(rowOf.offline).toEqual(new Date("2026-12-06T14:42:00Z"));
    expect(down.pending.find((r) => r.host === "init01")!.offline).toBeNull();
    expect(summarize(down)).toMatchObject({ pending: 2, updatable_now: 1 });
    expect(safeBatch(down)).toEqual(["sonarr"]);
    expect(safeTargets(down)).toEqual([{ container: "sonarr", host: "init01" }]);
  });

  test("[rh] C49: ignoring a version on a remote row hides only that unit", () => {
    const db = tempDb();
    for (const c of [{ ...sonarr }, { ...remote }, { ...remote, host: "init01", project: "immich" }]) addContainer(db, { ...c, project: c.project ?? undefined, notesRepo: c.notesRepo ?? undefined } as never);
    db.insert(updateEvent).values([{ receivedAt: now, status: "new", image: "ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", digest: "sha256:m", candidateVersion: "v3.5.0-cuda" }]).run();
    expect(loadBoard(db, now).board.pending.map((r) => r.host).sort()).toEqual(["init01", "pc-console"]);
    expect(unitKey(remote)).toBe("pc-console:immich_remote_ml/immich-app/immich");
    expect(unitKey({ ...remote, host: "init01" })).toBe("immich_remote_ml/immich-app/immich");
    expect(dismissVersion(db, "immich_machine_learning", "g@x", now, "pc-console")).toBe(true);
    expect(loadBoard(db, now).board.pending.map((r) => r.host)).toEqual(["init01"]);
  });
});

describe("requests naming a host", () => {
  const setup = () => {
    const db = tempDb();
    addContainer(db, { name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", host: "pc-console", project: "immich_remote_ml", tagKind: "fixed", tag: "v3.4.2-cuda", version: "v3.4.2-cuda", notesRepo: "immich-app/immich" });
    addContainer(db, { name: "sonarr", repo: "lscr.io/linuxserver/sonarr" });
    db.insert(host).values({ name: "pc-console", reachable: true, checkedAt: now }).run();
    return db;
  };

  test("[rh] C43: answers 202, 422 host_unreachable or 422 not_updatable; a missing host means init01", () => {
    const db = setup();
    const ok = requestUpdate(db, "immich_machine_learning", "g@x", { host: "pc-console", targetVersion: "v3.5.0-cuda" }, now);
    expect(ok.status).toBe(202);
    expect(db.select().from(updateRequest).get()).toMatchObject({ container: "immich_machine_learning", host: "pc-console", kind: "update", status: "queued" });
    expect(requestUpdate(db, "immich_machine_learning", "g@x", { host: "pc-console" }, now).status).toBe(409);
    expect(requestUpdate(db, "sonarr", "g@x", {}, now).status).toBe(202);
    expect(db.select().from(updateRequest).all().map((r) => r.host)).toEqual(["pc-console", "init01"]);
    // not on init01, not declared, unknown name
    for (const [name, h] of [["immich_machine_learning", undefined], ["immich_machine_learning", "other"], ["nope", "pc-console"]] as const) {
      expect(requestUpdate(db, name, "g@x", { host: h }, now)).toMatchObject({ status: 422, body: { error: "not_updatable" } });
    }
    const down = setup();
    down.update(host).set({ reachable: false }).run();
    expect(requestUpdate(down, "immich_machine_learning", "g@x", { host: "pc-console" }, now)).toEqual({ status: 422, body: { error: "host_unreachable", message: "O host não está respondendo." } });
    expect(down.select().from(updateRequest).all()).toHaveLength(0);
  });
});

describe("rollback offer per unit", () => {
  test("[rh] C15: the latest updated request is the unit's, whichever member it was queued under", () => {
    const db = tempDb();
    for (const name of ["srv", "ml"]) addContainer(db, { name, repo: `ghcr.io/x/${name}`, project: "immich", notesRepo: "immich-app/immich", tagKind: "fixed", tag: "v1", version: "v1" });
    const upd = (container: string) => db.insert(updateRequest).values({ container, requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, rollbackReady: true }).returning().get();
    const first = upd("srv");
    const second = upd("ml");
    // the older update of the unit is refused although it was queued under another member
    expect(requestRollback(db, first.id, "g@x", now)).toMatchObject({ status: 422, body: { error: "not_rollbackable" } });
    expect(requestRollback(db, second.id, "g@x", now).status).toBe(202);
  });
});

describe("POST /api/updates/{id}/rollback", () => {
  const setup = (o: { ready?: boolean | null } = {}) => {
    const db = tempDb();
    addContainer(db, { name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", tag: "v3.12.0", tagKind: "fixed", version: "v3.12.0", notesRepo: "bookorbit/bookorbit", project: "app-stack" });
    const [u] = db.insert(updateRequest).values({ container: "bookorbit", requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, fromVersion: "v3.11.0", targetVersion: "v3.12.0", rollbackReady: "ready" in o ? o.ready : true }).returning().all();
    return { db, u };
  };

  test("[rh] C20: answers 202, 404, 422 not_rollbackable, 422 image_gone and 409", () => {
    const { db, u } = setup();
    const ok = requestRollback(db, u.id, "g@x", now);
    expect(ok).toMatchObject({ status: 202, body: { container: "bookorbit", status: "queued" } });
    expect(db.select().from(updateRequest).all()[1]).toMatchObject({ kind: "rollback", rollbackOf: u.id, host: "init01", fromVersion: "v3.12.0", targetVersion: "v3.11.0", status: "queued" });
    // the unit is busy now
    expect(requestRollback(db, u.id, "g@x", now)).toMatchObject({ status: 409, body: { error: "already_queued" } });
    expect(requestRollback(db, 9999, "g@x", now)).toEqual({ status: 404, body: { error: "not_found", message: "Atualização não encontrada." } });

    // already undone
    const undone = setup();
    undone.db.insert(updateRequest).values({ container: "bookorbit", kind: "rollback", rollbackOf: undone.u.id, requestedBy: "g@x", status: "done", outcome: "reverted", requestedAt: now }).run();
    expect(requestRollback(undone.db, undone.u.id, "g@x", now)).toEqual({ status: 422, body: { error: "not_rollbackable", message: "Só a última atualização concluída pode ser desfeita." } });

    // not the latest updated
    const older = setup();
    older.db.insert(updateRequest).values({ container: "bookorbit", requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, rollbackReady: true }).run();
    expect(requestRollback(older.db, older.u.id, "g@x", now)).toMatchObject({ status: 422, body: { error: "not_rollbackable" } });

    // not an updated request
    const failed = setup();
    failed.db.update(updateRequest).set({ outcome: "rolled_back" }).run();
    expect(requestRollback(failed.db, failed.u.id, "g@x", now)).toMatchObject({ status: 422, body: { error: "not_rollbackable" } });

    // a host that does not answer takes no rollback either
    const down = setup();
    down.db.update(host).set({ reachable: false }).run();
    expect(requestRollback(down.db, down.u.id, "g@x", now)).toEqual({ status: 422, body: { error: "host_unreachable", message: "O host não está respondendo." } });
    expect(down.db.select().from(updateRequest).all()).toHaveLength(1);

    // image not ready: false and not checked yet
    for (const ready of [false, null]) {
      const gone = setup({ ready });
      expect(requestRollback(gone.db, gone.u.id, "g@x", now)).toEqual({ status: 422, body: { error: "image_gone", message: "A imagem anterior não está mais no host." } });
      expect(gone.db.select().from(updateRequest).all()).toHaveLength(1);
    }
  });
});
