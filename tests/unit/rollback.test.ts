import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { container, updateRequest, type Db } from "@/lib/db";
import { DEFAULT_SETTINGS, claimNext, processRequest, recoverInterrupted, type Settings } from "@/runner/executor";
import { runRequest } from "@/runner/dispatch";
import { markRollbackReady, processRollback } from "@/runner/rollback";
import type { ContainerInfo } from "@/runner/unit";
import { addContainer, tempDb } from "../helpers/db";
import { makeHost, type Runner } from "@/runner/docker";
import { memHost, untouched } from "../helpers/memhost";
import { updateEvent } from "@/lib/db";

const settings: Settings = { ...DEFAULT_SETTINGS, backupDir: "/srv/backups" };
const now = new Date("2026-12-06T15:00:00Z");
const DIR = "/srv/app";
const FILE = `${DIR}/docker-compose.yml`;
const compose = (tag: string) => `services:\n  bookorbit:\n    image: ghcr.io/bookorbit/bookorbit:${tag}\n  sidecar:\n    image: alpine:3\n    network_mode: service:bookorbit\n`;
const labels = (svc: string) => ({ "com.docker.compose.project": "app", "com.docker.compose.service": svc, "com.docker.compose.project.working_dir": DIR, "com.docker.compose.project.config_files": FILE });
const infos = (tag: string, imageId: string): ContainerInfo[] => [
  { id: "a", name: "bookorbit", image: `ghcr.io/bookorbit/bookorbit:${tag}`, imageId, labels: labels("bookorbit"), networkMode: "bridge", notesRepo: null, mounts: [] },
  { id: "b", name: "sidecar", image: "alpine:3", imageId: "sha256:alpine", labels: labels("sidecar"), networkMode: "container:a", notesRepo: null, mounts: [] },
];
const unhealthy = { status: "running", restarting: true, health: null };

/** A unit updated from v3.11.0 to v3.12.0 and now running the new image, with the update recorded as `updated`. */
function updated(o: { floating?: boolean; host?: string; backup?: string | null } = {}) {
  const host = o.host ?? "init01";
  const db = tempDb();
  addContainer(db, { name: "bookorbit", host, repo: "ghcr.io/bookorbit/bookorbit", tag: o.floating ? "latest" : "v3.12.0", tagKind: o.floating ? "floating" : "fixed", version: "v3.12.0", notesRepo: "bookorbit/bookorbit", project: "app" });
  const previous = JSON.stringify({ images: { bookorbit: "sha256:old" }, tag: o.floating ? null : "v3.11.0" });
  const [u] = db.insert(updateRequest).values({
    container: "bookorbit", host, requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, fromVersion: "v3.11.0", targetVersion: "v3.12.0",
    backup: o.backup === undefined ? "/srv/backups/bookorbit-20261206-111948.tar.gz" : o.backup, previous, rollbackReady: true,
  }).returning().all();
  const [r] = db.insert(updateRequest).values({ container: "bookorbit", host, kind: "rollback", rollbackOf: u.id, requestedBy: "g@x", status: "running", requestedAt: now, fromVersion: "v3.12.0", targetVersion: "v3.11.0" }).returning().all();
  const ref = o.floating ? "latest" : "v3.12.0";
  return { db, u, r, tag: ref };
}
const outcome = (db: Db, id: number) => db.select().from(updateRequest).where(eq(updateRequest.id, id)).get()!;

describe("rollback of an update", () => {
  test("[rh] C22: reverts from the recorded images and tag, not the compose backup, and takes no backup", async () => {
    const { db, r } = updated();
    // a later attempt overwrote the backup copy with a file that points somewhere else
    const m = memHost({ files: { [FILE]: compose("v3.12.0"), [`${FILE}.diun-dashboard.bak`]: compose("v9.9.9") }, images: ["sha256:old"], infos: infos("v3.12.0", "sha256:new") });
    await processRollback(db, m.host, r, settings);
    expect(m.files.get(FILE)).toContain("bookorbit:v3.11.0");
    expect(m.files.get(FILE)).not.toContain("v9.9.9");
    expect(m.log).toContain("tag sha256:old ghcr.io/bookorbit/bookorbit:v3.11.0");
    expect(m.log).toContain("compose up -d --no-deps --pull never --force-recreate bookorbit");
    // the container on its network namespace is recreated with it
    expect(m.log).toContain("compose up -d --no-deps --pull never --force-recreate sidecar");
    expect(m.log.some((l) => l.startsWith("backup"))).toBe(false);
    // floating tag: the compose file is untouched and the old image goes back under the same reference
    const f = updated({ floating: true });
    const mf = memHost({ files: { [FILE]: compose("latest") }, images: ["sha256:old"], infos: infos("latest", "sha256:new") });
    await processRollback(f.db, mf.host, f.r, settings);
    expect(mf.files.get(FILE)).toBe(compose("latest"));
    expect(mf.log).toContain("tag sha256:old ghcr.io/bookorbit/bookorbit:latest");
    expect(outcome(f.db, f.r.id).outcome).toBe("reverted");
  });

  test("[rh] C23: a healthy rollback writes reverted with its detail, refreshing the inventory before done", async () => {
    const { db, r } = updated();
    const m = memHost({ files: { [FILE]: compose("v3.12.0") }, images: ["sha256:old"], infos: infos("v3.12.0", "sha256:new") });
    let statusAtRefresh = "";
    await processRollback(db, m.host, r, settings, async () => { statusAtRefresh = outcome(db, r.id).status; });
    expect(statusAtRefresh).toBe("running");
    expect(outcome(db, r.id)).toMatchObject({ status: "done", outcome: "reverted", detail: "Voltou para v3.11.0. Dados não restaurados; backup bookorbit-20261206-111948.tar.gz" });
    const none = updated({ backup: null });
    const m2 = memHost({ files: { [FILE]: compose("v3.12.0") }, images: ["sha256:old"], infos: infos("v3.12.0", "sha256:new") });
    await processRollback(none.db, m2.host, none.r, settings);
    expect(outcome(none.db, none.r.id).detail).toBe("Voltou para v3.11.0. Dados não restaurados; sem backup");
  });

  test("[rh] C24: an unhealthy rollback writes rollback_unhealthy and leaves the unit as it is", async () => {
    const { db, r } = updated();
    const m = memHost({ files: { [FILE]: compose("v3.12.0") }, images: ["sha256:old"], infos: infos("v3.12.0", "sha256:new"), health: () => unhealthy });
    await processRollback(db, m.host, r, settings);
    expect(outcome(db, r.id).outcome).toBe("rollback_unhealthy");
    // it is not moved forward again: one recreate of the unit and nothing after it
    expect(m.log.filter((l) => l.includes("--force-recreate bookorbit"))).toHaveLength(1);
    expect(m.log.filter((l) => l.startsWith("tag"))).toEqual(["tag sha256:old ghcr.io/bookorbit/bookorbit:v3.11.0"]);
    expect(m.files.get(FILE)).toContain("bookorbit:v3.11.0");
  });

  test("[rh] C25: an image gone at execution writes failed naming it and touches nothing", async () => {
    const { db, r } = updated();
    const m = memHost({ files: { [FILE]: compose("v3.12.0") }, images: [], infos: infos("v3.12.0", "sha256:new") });
    await processRollback(db, m.host, r, settings);
    expect(outcome(db, r.id)).toMatchObject({ outcome: "failed", detail: "A imagem anterior de bookorbit não está mais no host." });
    expect(m.log).toEqual([]);
    expect(m.files.get(FILE)).toBe(compose("v3.12.0"));
  });

  test("[rh] C26: a restart during a rollback puts the unit back as before and writes failed interrupted", async () => {
    const { db, r } = updated();
    // the state saved before the rollback began: the new image under the new tag, the compose file already edited back
    const recovery = { images: { bookorbit: "sha256:new" }, tag: "v3.12.0", refs: { bookorbit: "ghcr.io/bookorbit/bookorbit:v3.12.0" }, dir: DIR, files: [FILE], services: ["bookorbit"], dependents: ["sidecar"], edited: [FILE] };
    db.update(updateRequest).set({ previous: JSON.stringify(recovery) }).where(eq(updateRequest.id, r.id)).run();
    const m = memHost({ files: { [FILE]: compose("v3.11.0"), [`${FILE}.diun-dashboard.bak`]: compose("v3.12.0") }, images: ["sha256:new"], infos: infos("v3.11.0", "sha256:old") });
    expect(await recoverInterrupted(db, m.host, settings)).toBe(1);
    expect(outcome(db, r.id)).toMatchObject({ status: "done", outcome: "failed", detail: "interrupted" });
    expect(m.files.get(FILE)).toBe(compose("v3.12.0"));
    expect(m.log).toContain("tag sha256:new ghcr.io/bookorbit/bookorbit:v3.12.0");
  });

  test("[rh] C28: records on each container's latest updated request whether its previous images still exist", async () => {
    const db = tempDb();
    addContainer(db, { name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", project: "app" });
    addContainer(db, { name: "papra", repo: "ghcr.io/papra-hq/papra", project: "papra" });
    const upd = (container: string, imageId: string) => db.insert(updateRequest).values({ container, requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, previous: JSON.stringify({ images: { [container]: imageId }, tag: null }) }).returning().get();
    const older = upd("bookorbit", "sha256:ancient");
    const latest = upd("bookorbit", "sha256:old");
    const gone = upd("papra", "sha256:missing");
    const m = memHost({ images: ["sha256:old", "sha256:ancient"], infos: [] });
    await markRollbackReady(db, m.host);
    const ready = (id: number) => db.select().from(updateRequest).where(eq(updateRequest.id, id)).get()!.rollbackReady;
    expect([ready(latest.id), ready(gone.id)]).toEqual([true, false]);
    // an older request is not the one that can be undone: left alone
    expect(ready(older.id)).toBeNull();
    // the image leaves the host: the next run turns it false
    m.images.delete("sha256:old");
    await markRollbackReady(db, m.host);
    expect(ready(latest.id)).toBe(false);
    // a host that does not answer keeps what it had
    const down = { ...m.host, imageId: async () => { throw new Error("ssh timeout"); } };
    m.images.add("sha256:old");
    await markRollbackReady(db, down);
    expect(ready(latest.id)).toBe(false);
  });

  test("[rh] C28: only no such image reads as gone; a host that fails is not an image that is gone", async () => {
    const runner = (fail: string): Runner => ({ exec: async () => { throw new Error(fail); }, exists: async () => false, read: async () => "", write: async () => {}, copy: async () => {}, list: async () => [], remove: async () => {} });
    expect(await makeHost(runner("docker image inspect: Error response from daemon: No such image: sha256:x")).imageId("sha256:x")).toBeNull();
    await expect(makeHost(runner("ssh: connect to host 100.83.47.57 port 22: Connection timed out")).imageId("sha256:x")).rejects.toThrow("Connection timed out");
    // and markRollbackReady keeps what it had when that happens
    const db = tempDb();
    addContainer(db, { name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", project: "app" });
    const r = db.insert(updateRequest).values({ container: "bookorbit", requestedBy: "g@x", status: "done", outcome: "updated", requestedAt: now, rollbackReady: true, previous: JSON.stringify({ images: { bookorbit: "sha256:old" }, tag: null }) }).returning().get();
    await markRollbackReady(db, makeHost(runner("ssh: Connection timed out")));
    expect(db.select().from(updateRequest).where(eq(updateRequest.id, r.id)).get()!.rollbackReady).toBe(true);
  });

  test("[rh] C29: an automatic rollback of a failed update keeps outcome rolled_back", async () => {
    const db = tempDb();
    addContainer(db, { name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", tag: "v3.11.0", tagKind: "fixed", version: "v3.11.0", notesRepo: "bookorbit/bookorbit", project: "app" });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: "ghcr.io/bookorbit/bookorbit:v3.12.0", digest: "sha256:n" }).run();
    const [req] = db.insert(updateRequest).values({ container: "bookorbit", requestedBy: "g@x", status: "running", requestedAt: now, targetVersion: "v3.12.0" }).returning().all();
    const m = memHost({
      files: { [FILE]: compose("v3.11.0") }, images: ["sha256:old"], infos: infos("v3.11.0", "sha256:old"),
      pulled: (ref) => (ref.endsWith("v3.12.0") ? "sha256:new" : ref.endsWith("v3.11.0") ? "sha256:old" : null),
      health: (phase) => (phase === "new" ? unhealthy : { status: "running", restarting: false, health: "healthy" }),
    });
    await processRequest(db, m.host, req, settings);
    expect(outcome(db, req.id)).toMatchObject({ outcome: "rolled_back" });
    expect(m.files.get(FILE)).toContain("bookorbit:v3.11.0");
  });
});

describe("a request runs on the host it names", () => {
  test("[rh] C51: a rollback of an update on a remote host runs through that host", async () => {
    const { db, r } = updated({ host: "pc-console" });
    const remote = memHost({ files: { [FILE]: compose("v3.12.0") }, images: ["sha256:old"], infos: infos("v3.12.0", "sha256:new") });
    await runRequest(db, (name) => (name === "pc-console" ? remote.host : untouched()), r, () => settings);
    expect(outcome(db, r.id)).toMatchObject({ outcome: "reverted" });
    expect(remote.files.get(FILE)).toContain("bookorbit:v3.11.0");
    expect(remote.log).toContain("tag sha256:old ghcr.io/bookorbit/bookorbit:v3.11.0");
    expect(db.select().from(container).all()[0].host).toBe("pc-console");
    expect(claimNext(db)).toBeNull();
  });
});
