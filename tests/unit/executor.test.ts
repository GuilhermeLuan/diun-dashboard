import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { updateEvent, updateRequest, type Db } from "@/lib/db";
import { backupSizeError } from "@/runner/docker";
import { claimNext, recoverInterrupted, processRequest, type Host, type ContainerState, type Settings } from "@/runner/executor";
import type { ContainerInfo, Unit } from "@/runner/unit";
import { addContainer, tempDb } from "../helpers/db";

const fast: Omit<Settings, "backupDir"> = { backupLimitMb: 2048, healthTimeoutMs: 180_000, stableMs: 20_000, pollMs: 5_000 };

type FakeOpts = { pullChanges?: boolean; backupError?: string; upError?: string; health?: (phase: "new" | "rollback", t: number) => ContainerState };

function setup(o: { fixed?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), "dd-host-"));
  const dir = join(root, "immich");
  mkdirSync(dir);
  const file = join(dir, "docker-compose.yml");
  const compose = `services:\n  immich-server:\n    image: ghcr.io/immich-app/immich-server:v3.4.2\n    volumes:\n      - ./upload:/data\n  immich-machine-learning:\n    image: ghcr.io/immich-app/immich-machine-learning:v3.4.2\n  database:\n    image: postgres:14\n`;
  writeFileSync(file, compose);
  const backupDir = join(root, "backups");
  mkdirSync(backupDir);
  const db = tempDb();
  const tagKind = o.fixed === false ? "floating" : "fixed";
  addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", notesRepo: "immich-app/immich", tagKind, version: "v3.4.2" });
  addContainer(db, { name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", project: "immich", notesRepo: "immich-app/immich", tagKind, version: "v3.4.2" });
  const labels = (svc: string) => ({ "com.docker.compose.project": "immich", "com.docker.compose.service": svc, "com.docker.compose.project.working_dir": dir, "com.docker.compose.project.config_files": file });
  const infos: ContainerInfo[] = [
    { id: "a", name: "immich_server", image: "ghcr.io/immich-app/immich-server:v3.4.2", imageId: "sha256:old-server", labels: labels("immich-server"), networkMode: "bridge", notesRepo: null, mounts: [{ type: "bind", source: join(dir, "upload"), destination: "/data" }, { type: "bind", source: "/srv/photos", destination: "/photos" }] },
    { id: "b", name: "immich_machine_learning", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2", imageId: "sha256:old-ml", labels: labels("immich-machine-learning"), networkMode: "bridge", notesRepo: null, mounts: [] },
  ];
  return { db, dir, file, compose, backupDir, infos };
}

function fakeHost(infos: ContainerInfo[], o: FakeOpts = {}) {
  let t = 0;
  let phase: "new" | "rollback" = "new";
  const log: string[] = [];
  const host: Host = {
    listContainers: async () => infos,
    compose: async (_d, _f, args) => {
      log.push(`compose ${args.join(" ")}`);
      if (args.includes("--force-recreate") && !args.includes("sidecar")) phase = "rollback";
      else if (o.upError && args[0] === "up") throw new Error(o.upError);
    },
    imageId: async (ref) => (o.pullChanges === false ? (ref.includes("machine") ? "sha256:old-ml" : "sha256:old-server") : `sha256:new-${ref}`),
    state: async (_u: Unit, _n: string) => (o.health ?? (() => ({ status: "running", restarting: false, health: "healthy" })))(phase, t),
    tag: async (id, ref) => { log.push(`tag ${id} ${ref}`); },
    backup: async (sources, out) => { log.push(`backup ${sources.join(",")} -> ${out}`); if (o.backupError) throw new Error(o.backupError); },
    listFiles: async () => ["immich_server-20261101-000000.tar.gz", "immich_server-20261102-000000.tar.gz", "immich_server-20261129-120000.tar.gz"],
    remove: async (p) => { log.push(`rm ${p}`); },
    exists: async (p) => existsSync(p),
    readFile: async (p) => readFileSync(p, "utf8"),
    writeFile: async (p, text) => writeFileSync(p, text),
    copyFile: async (a, b) => copyFileSync(a, b),
    sleep: async (ms) => { t += ms; },
    now: () => Date.UTC(2026, 10, 29, 15, 0, 0) + t,
  };
  return { host, log };
}

function queue(db: Db, target: string | null = "v3.5.0") {
  db.insert(updateRequest).values({ container: "immich_server", requestedBy: "g@x", status: "queued", targetVersion: target, requestedAt: new Date() }).run();
  return claimNext(db)!;
}
const row = (db: Db) => db.select().from(updateRequest).get()!;

describe("update runner", () => {
  test("C30 claims the oldest queued request once", () => {
    const db = tempDb();
    const at = new Date("2026-11-29T15:00:00Z");
    for (const c of ["a", "b"]) db.insert(updateRequest).values({ container: c, requestedBy: "g", status: "queued", requestedAt: at }).run();
    const first = claimNext(db, at)!;
    expect(first.container).toBe("a");
    expect(db.select().from(updateRequest).where(eq(updateRequest.id, first.id)).get()).toMatchObject({ status: "running", startedAt: at });
    expect(claimNext(db, at)).toBeNull();
    db.update(updateRequest).set({ status: "done" }).where(eq(updateRequest.id, first.id)).run();
    expect(claimNext(db, at)!.container).toBe("b");
  });

  test("C32 edits only the unit image tags and keeps a copy", async () => {
    const s = setup();
    const { host } = fakeHost(s.infos);
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(readFileSync(`${s.file}.diun-dashboard.bak`, "utf8")).toBe(s.compose);
    expect(readFileSync(s.file, "utf8")).toBe(s.compose.replace("immich-server:v3.4.2", "immich-server:v3.5.0").replace("immich-machine-learning:v3.4.2", "immich-machine-learning:v3.5.0"));
    expect(row(s.db).unit).toBe(JSON.stringify(["immich-server", "immich-machine-learning"]));
  });

  test("C33 finishes no_update when nothing is pulled", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos, { pullChanges: false });
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "no_update" });
    expect(readFileSync(s.file, "utf8")).toBe(s.compose);
    expect(log.some((l) => l.startsWith("compose stop"))).toBe(false);
  });

  test("AD-016 a request that skips the backup updates without one", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos, { backupError: "over the limit" });
    await processRequest(s.db, host, { ...queue(s.db), skipBackup: true }, { ...fast, backupDir: s.backupDir });
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "updated", backup: null, detail: "sem backup" });
    expect(log.some((l) => l.startsWith("backup") || l.startsWith("rm "))).toBe(false);
  });

  test("C35 finishes backup_failed and restores", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos, { backupError: "backup of 2400 MB is over the limit of 2048 MB" });
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "backup_failed", detail: "backup of 2400 MB is over the limit of 2048 MB" });
    expect(readFileSync(s.file, "utf8")).toBe(s.compose);
    expect(log).toContain("tag sha256:old-server ghcr.io/immich-app/immich-server:v3.4.2");
    expect(log.at(-1)).toBe("compose start immich-server immich-machine-learning");
    expect(log.some((l) => l.startsWith("compose up"))).toBe(false);
  });

  test("C36 finishes updated when healthy", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos);
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    const r = row(s.db);
    expect(r).toMatchObject({ status: "done", outcome: "updated", backup: join(s.backupDir, "immich_server-20261129-120000.tar.gz") });
    expect(JSON.parse(r.previous!)).toEqual({ images: { immich_server: "sha256:old-server", immich_machine_learning: "sha256:old-ml" }, tag: "v3.4.2" });
    // only the bind mount inside the project is archived, never /srv/photos
    expect(log.find((l) => l.startsWith("backup"))).toBe(`backup ${join(s.dir, "upload")} -> ${r.backup}`);
    expect(log).toContain(`rm ${join(s.backupDir, "immich_server-20261101-000000.tar.gz")}`);
    expect(log).not.toContain(`rm ${join(s.backupDir, "immich_server-20261102-000000.tar.gz")}`);
  });

  test("C36 waits for 20 s of stable health within 180 s", async () => {
    const s = setup({ fixed: false });
    // healthy only from t=150s: 150 + 20 <= 180, so it passes
    const { host } = fakeHost(s.infos, { health: (_p, t) => ({ status: "running", restarting: false, health: t >= 150_000 ? "healthy" : "starting" }) });
    await processRequest(s.db, host, queue(s.db, null), { ...fast, backupDir: s.backupDir });
    expect(row(s.db).outcome).toBe("updated");
    expect(existsSync(`${s.file}.diun-dashboard.bak`)).toBe(false);
  });

  test("C37 rolls back an unhealthy unit", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos, { health: (p) => ({ status: "running", restarting: false, health: p === "new" ? "unhealthy" : "healthy" }) });
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(row(s.db)).toMatchObject({ outcome: "rolled_back" });
    expect(row(s.db).detail).toBe("A nova imagem falhou no health check; a versão anterior está rodando. Backup: immich_server-20261129-120000.tar.gz");
    expect(readFileSync(s.file, "utf8")).toBe(s.compose);
    expect(log).toContain("tag sha256:old-ml ghcr.io/immich-app/immich-machine-learning:v3.4.2");
    expect(log).toContain("compose up -d --no-deps --pull never --force-recreate immich-server immich-machine-learning");

    const s2 = setup();
    const h2 = fakeHost(s2.infos, { health: () => ({ status: "exited", restarting: false, health: null }) });
    await processRequest(s2.db, h2.host, queue(s2.db), { ...fast, backupDir: s2.backupDir });
    expect(row(s2.db)).toMatchObject({ outcome: "rollback_unhealthy" });
    // healthy at 165s cannot be stable for 20s before 180s
    const s3 = setup();
    const h3 = fakeHost(s3.infos, { health: (p, t) => ({ status: "running", restarting: false, health: p === "new" && t < 165_000 ? "starting" : "healthy" }) });
    await processRequest(s3.db, h3.host, queue(s3.db), { ...fast, backupDir: s3.backupDir });
    expect(row(s3.db).outcome).toBe("rolled_back");
  });

  test("C38 rolls back interrupted requests", async () => {
    // nothing touched yet (no saved state): failed / interrupted; the queued one is left alone
    const db = tempDb();
    db.insert(updateRequest).values({ container: "a", requestedBy: "g", status: "running", requestedAt: new Date() }).run();
    db.insert(updateRequest).values({ container: "b", requestedBy: "g", status: "queued", requestedAt: new Date() }).run();
    expect(await recoverInterrupted(db, fakeHost([]).host, { ...fast, backupDir: "/x" })).toBe(1);
    const [a, b] = db.select().from(updateRequest).all();
    expect(a).toMatchObject({ status: "done", outcome: "failed", detail: "interrupted" });
    expect(b.status).toBe("queued");

    // cut off after the stop: the compose file, the image tags and the containers come back
    const s = setup();
    const req = queue(s.db);
    // the runner dies during the stop: processRequest never comes back and the row stays running
    const cut = fakeHost(s.infos);
    const original = cut.host.compose;
    cut.host.compose = async (d, f, args) => { await original(d, f, args); if (args[0] === "stop") await new Promise(() => {}); };
    void processRequest(s.db, cut.host, req, { ...fast, backupDir: s.backupDir });
    await new Promise((r) => setTimeout(r, 50));
    expect(row(s.db).status).toBe("running");
    const saved = row(s.db).previous!;
    expect(JSON.parse(saved)).toMatchObject({ dir: s.dir, services: ["immich-server", "immich-machine-learning"], edited: [s.file] });
    const { host, log } = fakeHost(s.infos);
    expect(await recoverInterrupted(s.db, host, { ...fast, backupDir: s.backupDir })).toBe(1);
    expect(readFileSync(s.file, "utf8")).toBe(s.compose);
    expect(log).toEqual([
      "tag sha256:old-server ghcr.io/immich-app/immich-server:v3.4.2",
      "tag sha256:old-ml ghcr.io/immich-app/immich-machine-learning:v3.4.2",
      "compose up -d --no-deps --pull never --force-recreate immich-server immich-machine-learning",
    ]);
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "rolled_back", detail: "A atualização foi interrompida (runner reiniciado); a versão anterior foi restaurada." });
  });

  test("C58 rolls back an error after the stop", async () => {
    const s = setup();
    const { host, log } = fakeHost(s.infos, { upError: "port is already allocated" });
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(readFileSync(s.file, "utf8")).toBe(s.compose);
    expect(log.slice(-3)).toEqual([
      "tag sha256:old-server ghcr.io/immich-app/immich-server:v3.4.2",
      "tag sha256:old-ml ghcr.io/immich-app/immich-machine-learning:v3.4.2",
      "compose up -d --no-deps --pull never --force-recreate immich-server immich-machine-learning",
    ]);
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "rolled_back", detail: "Erro no meio da atualização (port is already allocated); a versão anterior está rodando." });
  });
});

describe("update runner, run-time choices", () => {
  test("C36 finishes updated when healthy", async () => {
    // the inventory refresh runs before done is written, so the page never sees done with the old row
    const s = setup();
    const { host } = fakeHost(s.infos);
    const seen: (string | null)[] = [];
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir }, async () => { seen.push(row(s.db).status); });
    expect(seen).toEqual(["running"]);
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "updated" });
  });

  test("C32 edits only the unit image tags and keeps a copy", async () => {
    // a newer tag that arrived after the click wins over the one stored in the request
    const s = setup();
    s.db.insert(updateEvent).values({ receivedAt: new Date(), status: "new", image: "ghcr.io/immich-app/immich-server:v3.6.0", digest: "sha256:n" }).run();
    const { host } = fakeHost(s.infos);
    await processRequest(s.db, host, queue(s.db, "v3.5.0"), { ...fast, backupDir: s.backupDir });
    expect(readFileSync(s.file, "utf8")).toContain("immich-server:v3.6.0");
    expect(row(s.db).targetVersion).toBe("v3.6.0");
  });

  test("C32 edits only the unit image tags and keeps a copy", async () => {
    // a tag taken from a variable is not rewritten: the request fails and the file is untouched
    const s = setup();
    const withVar = s.compose.replace("immich-server:v3.4.2", "immich-server:${IMMICH_VERSION:-release}");
    writeFileSync(s.file, withVar);
    const { host, log } = fakeHost(s.infos);
    await processRequest(s.db, host, queue(s.db), { ...fast, backupDir: s.backupDir });
    expect(row(s.db)).toMatchObject({ status: "done", outcome: "failed" });
    expect(row(s.db).detail).toContain("vem de uma variável");
    expect(readFileSync(s.file, "utf8")).toBe(withVar);
    expect(log.some((l) => l.startsWith("compose stop"))).toBe(false);
  });

  test("C35 finishes backup_failed and restores", () => {
    expect(backupSizeError(2048, 2048)).toBeNull();
    expect(backupSizeError(2049, 2048)).toBe("Backup de 2 GB passa do limite de 2 GB; nada mudou.");
    expect(backupSizeError(2458, 2048)).toBe("Backup de 2.4 GB passa do limite de 2 GB; nada mudou.");
  });
});

test("C60 recreates network dependents", async () => {
  // qbittorrent on network_mode service:gluetun keeps the old namespace: recreated after the update and after a rollback
  const s = setup({ fixed: false });
  const sidecar: ContainerInfo = { id: "c", name: "sidecar", image: "sidecar:latest", imageId: "sha256:side", labels: { ...s.infos[0].labels, "com.docker.compose.service": "sidecar" }, networkMode: "container:a", notesRepo: null, mounts: [] };
  const infos = [...s.infos, sidecar];
  const ok = fakeHost(infos);
  await processRequest(s.db, ok.host, queue(s.db, null), { ...fast, backupDir: s.backupDir });
  expect(row(s.db).outcome).toBe("updated");
  expect(ok.log).toContain("compose up -d --no-deps --pull never --force-recreate sidecar");
  expect(ok.log.some((l) => l.startsWith("compose restart"))).toBe(false);

  const s2 = setup({ fixed: false });
  const bad = fakeHost([...s2.infos, sidecar], { health: (p) => ({ status: "running", restarting: false, health: p === "new" ? "unhealthy" : "healthy" }) });
  await processRequest(s2.db, bad.host, queue(s2.db, null), { ...fast, backupDir: s2.backupDir });
  expect(row(s2.db).outcome).toBe("rolled_back");
  expect(bad.log.slice(-2)).toEqual([
    "compose up -d --no-deps --pull never --force-recreate immich-server immich-machine-learning",
    "compose up -d --no-deps --pull never --force-recreate sidecar",
  ]);
});
