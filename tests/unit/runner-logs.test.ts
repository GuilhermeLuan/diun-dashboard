import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { appLog, updateRequest, type Db } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import { runRequest } from "@/runner/dispatch";
import { claimNext, finish, processRequest, recoverInterrupted, type ContainerState, type Host, type Settings } from "@/runner/executor";
import { probeHosts } from "@/runner/hosts";
import { inventoryRound } from "@/runner/round";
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


const events = (db: Db) => db.select().from(appLog).all().map((e) => [e.level, e.area, e.message] as const);
const messages = (db: Db) => events(db).map((e) => e[2]);

describe("logs of the update runner", () => {
  test("C7 C8 C9 a successful update logs the claim, each step and the outcome, in order", async () => {
    const { db, backupDir, infos } = setup();
    const { host } = fakeHost(infos);
    const req = queue(db);
    await runRequest(db, host, req, () => ({ ...fast, backupDir }));
    const m = messages(db);
    expect(m[0]).toBe("update #1 init01/immich_server · pedido iniciado");
    expect(m.slice(1).map((x) => x.replace(/immich_server-\d{8}-\d{6}\.tar\.gz/, "<arquivo>"))).toEqual([
      "update #1 init01/immich_server · pull: imagem nova de immich_server, immich_machine_learning",
      "update #1 init01/immich_server · backup: <arquivo>",
      "update #1 init01/immich_server · recriação: immich-server, immich-machine-learning",
      "update #1 init01/immich_server · health check: passou",
      "update #1 init01/immich_server · updated",
    ]);
    expect(events(db).every((e) => e[0] === "info" && e[1] === "atualizacao")).toBe(true);
  });

  test("C8 C9 a failed backup logs the error step and a backup_failed error outcome with its detail", async () => {
    const { db, backupDir, infos } = setup();
    const { host } = fakeHost(infos, { backupError: "limite de 2 GB" });
    await processRequest(db, host, queue(db), { ...fast, backupDir });
    const failed = db.select().from(appLog).all().filter((e) => e.level === "error");
    expect(failed.map((e) => e.message)).toEqual(["update #1 init01/immich_server · backup: limite de 2 GB", "update #1 init01/immich_server · backup_failed"]);
    expect(failed[1].detail).toBe("limite de 2 GB");
  });

  test("C8 C9 an update that fails its health check logs the failed step, the one after the rollback and a rolled_back error", async () => {
    const { db, backupDir, infos } = setup();
    const { host } = fakeHost(infos, { health: (phase) => (phase === "new" ? { status: "exited", restarting: false, health: null } : { status: "running", restarting: false, health: "healthy" }) });
    await processRequest(db, host, queue(db), { ...fast, backupDir });
    const all = events(db);
    expect(all.filter((e) => e[2].includes("health check"))).toEqual([
      ["error", "atualizacao", "update #1 init01/immich_server · health check: falhou"],
      ["info", "atualizacao", "update #1 init01/immich_server · health check após rollback: passou"],
    ]);
    expect(all.at(-1)).toEqual(["error", "atualizacao", "update #1 init01/immich_server · rolled_back"]);
  });

  test("C9 the level of the outcome: error for failed, backup_failed, rolled_back and rollback_unhealthy, info for the rest", () => {
    const db = tempDb();
    const outcomes = ["updated", "reverted", "no_update", "refused", "failed", "backup_failed", "rolled_back", "rollback_unhealthy"];
    outcomes.forEach((outcome, i) => {
      db.insert(updateRequest).values({ container: "x", requestedBy: "a", status: "running", requestedAt: new Date(), kind: i === 1 ? "rollback" : "update" }).run();
      finish(db, i + 1, { outcome, detail: `d${i}` });
    });
    expect(events(db).map((e) => [e[0], e[2].split(" · ")[1]])).toEqual([
      ["info", "updated"], ["info", "reverted"], ["info", "no_update"], ["info", "refused"],
      ["error", "failed"], ["error", "backup_failed"], ["error", "rolled_back"], ["error", "rollback_unhealthy"],
    ]);
    expect(db.select().from(appLog).all()[1].message).toBe("rollback #2 init01/x · reverted");
  });

  test("C10 an inventory round logs hosts, containers, analyses and duration; a failure logs the error and goes on to the caller", async () => {
    const db = tempDb();
    await inventoryRound(db, ["init01", "pc-console"], async () => ({ containers: 12, analyses: 3 }));
    expect(events(db)[0].slice(0, 2)).toEqual(["info", "inventario"]);
    expect(events(db)[0][2]).toMatch(/^init01, pc-console: 12 containers, 3 análises, \d+ ms$/);
    await expect(inventoryRound(db, ["init01"], async () => { throw new Error("docker.sock negado"); })).rejects.toThrow("docker.sock negado");
    expect(events(db)[1]).toEqual(["error", "inventario", "init01: inventário falhou: docker.sock negado"]);
  });

  test("C16 an inventory round removes the logs older than 14 days before it logs", async () => {
    const db = tempDb();
    logEvent(db, "info", "host", "velho", undefined, new Date(Date.now() - 15 * 86_400_000));
    logEvent(db, "info", "host", "recente", undefined, new Date(Date.now() - 86_400_000));
    await inventoryRound(db, ["init01"], async () => ({ containers: 0, analyses: 0 }));
    expect(messages(db)[0]).toBe("recente");
    expect(messages(db)).not.toContain("velho");
  });

  test("C11 a host going offline and coming back is logged; a second failure is not", async () => {
    const db = tempDb();
    const answers = [false, true, false, false];
    const registry = { remote: ["pc-console"], ping: async () => answers.shift()! };
    for (let i = 0; i < 4; i++) await probeHosts(db, registry, new Date(i * 300_000), async () => undefined);
    expect(events(db)).toEqual([["warn", "host", "pc-console ficou offline"], ["info", "host", "pc-console voltou"], ["warn", "host", "pc-console ficou offline"]]);
  });

  test("C11 a request cut off by a restart logs a warn when the runner recovers it", async () => {
    const { db } = setup();
    db.insert(updateRequest).values({ container: "immich_server", requestedBy: "g@x", status: "running", requestedAt: new Date() }).run();
    await recoverInterrupted(db, fakeHost([]).host, { ...fast, backupDir: "/x" });
    expect(events(db)[0]).toEqual(["warn", "atualizacao", "update #1 init01/immich_server · interrompido; recuperando ao iniciar o runner"]);
  });
});
