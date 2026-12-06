import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { container, host, updateEvent, updateRequest } from "@/lib/db";
import { runRequest } from "@/runner/dispatch";
import { DEFAULT_SETTINGS, type Settings } from "@/runner/executor";
import { makeHost, type Runner } from "@/runner/docker";
import { createRegistry, probeHosts, setReachable } from "@/runner/hosts";
import { runInventories, runInventory, type InventoryReader, type RawContainer } from "@/runner/inventory";
import { quote, remoteCommand, sshArgs, sshRunner } from "@/runner/ssh";
import type { ContainerInfo } from "@/runner/unit";
import { addContainer, tempDb } from "../helpers/db";
import { memHost, untouched } from "../helpers/memhost";

const now = new Date("2026-12-06T14:42:00Z");
const raw = (name: string, image = `ghcr.io/x/${name}:latest`): RawContainer => ({
  id: name, name, image, imageId: `sha256:${name}`, env: {}, imageLabels: {}, repoDigests: [`${image.split(":")[0]}@sha256:${name}d`],
  labels: { "com.docker.compose.project": name, "com.docker.compose.service": name, "com.docker.compose.project.working_dir": `/home/guilherme/${name}` },
});
const reader = (rows: RawContainer[] | Error): InventoryReader => ({ running: async () => { if (rows instanceof Error) throw rows; return rows; }, probe: async () => null, digestTag: async () => null });
const opts = { upstreams: {}, selfProject: null };

describe("inventory of several hosts", () => {
  test("[rh] C37: reads every host and each row carries its host, the same name giving two rows", async () => {
    const db = tempDb();
    const n = await runInventories(db, [{ name: "init01", reader: reader([raw("immich_machine_learning", "ghcr.io/immich-app/immich-machine-learning:v3.4.2")]) }, { name: "pc-console", reader: reader([raw("immich_machine_learning", "ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda")]) }], opts, now);
    expect(n).toBe(2);
    expect(db.select().from(container).all().map((r) => [r.host, r.name, r.tag]).sort()).toEqual([["init01", "immich_machine_learning", "v3.4.2"], ["pc-console", "immich_machine_learning", "v3.4.2-cuda"]]);
  });

  test("[rh] C38: a host that does not answer keeps its rows and is marked unreachable, the others still update", async () => {
    const db = tempDb();
    await runInventories(db, [{ name: "init01", reader: reader([raw("old")]) }, { name: "pc-console", reader: reader([raw("ml")]) }], opts, now, (n, ok, at) => setReachable(db, n, ok, at));
    const later = new Date(now.getTime() + 60_000);
    await runInventories(db, [{ name: "init01", reader: reader([raw("fresh")]) }, { name: "pc-console", reader: reader(new Error("ssh: connect timed out")) }], opts, later, (n, ok, at) => setReachable(db, n, ok, at));
    expect(db.select().from(container).all().map((r) => `${r.host}/${r.name}`).sort()).toEqual(["init01/fresh", "pc-console/ml"]);
    const state = (n: string) => db.select().from(host).where(eq(host.name, n)).get()!;
    expect(state("pc-console")).toMatchObject({ reachable: false, checkedAt: later });
    expect(state("init01")).toMatchObject({ reachable: true });
    // it stays offline "since" its first failure, however often it is tried again
    const again = new Date(later.getTime() + 300_000);
    await runInventories(db, [{ name: "pc-console", reader: reader(new Error("still down")) }], opts, again, (n, ok, at) => setReachable(db, n, ok, at));
    expect(state("pc-console")).toMatchObject({ reachable: false, checkedAt: later });
  });

  test("[rh] C40: a container absent from a reachable host's inventory is deleted", async () => {
    const db = tempDb();
    await runInventory(db, reader([raw("a"), raw("b")]), opts, now, "pc-console");
    await runInventory(db, reader([raw("a")]), opts, now, "pc-console");
    expect(db.select().from(container).all().map((r) => r.name)).toEqual(["a"]);
  });

  test("[rh] C39: probes remote hosts; an answer after silence marks reachable and runs that host's inventory", async () => {
    const db = tempDb();
    const answers: Record<string, boolean[]> = { "pc-console": [false, true, false, false] };
    const registry = { remote: ["pc-console"], ping: async (n: string) => answers[n].shift()! };
    const back: string[] = [];
    const state = () => db.select().from(host).where(eq(host.name, "pc-console")).get()!;
    const at = (min: number) => new Date(now.getTime() + min * 60_000);
    await probeHosts(db, registry, at(0), async (n) => { back.push(n); });
    expect(state()).toMatchObject({ reachable: false, checkedAt: at(0) });
    await probeHosts(db, registry, at(5), async (n) => { back.push(n); });
    expect(state()).toMatchObject({ reachable: true });
    expect(back).toEqual(["pc-console"]);
    // a failed probe after being back marks it offline again; a second failure keeps the first time
    await probeHosts(db, registry, at(10), async (n) => { back.push(n); });
    await probeHosts(db, registry, at(15), async (n) => { back.push(n); });
    expect(state()).toMatchObject({ reachable: false, checkedAt: at(10) });
    expect(back).toEqual(["pc-console"]);
  });
});

describe("an update on a remote host", () => {
  const settings: Settings = { ...DEFAULT_SETTINGS, backupDir: "/home/guilherme/backups", backupLimitMb: 2048 };
  const DIR = "/home/guilherme/immich-ml";
  const FILE = `${DIR}/docker-compose.yml`;
  const compose = (tag: string) => `services:\n  immich-machine-learning:\n    image: ghcr.io/immich-app/immich-machine-learning:${tag}\n`;
  const info = (extra: Record<string, string> = {}): ContainerInfo[] => [{
    id: "a", name: "immich_machine_learning", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda", imageId: "sha256:old", networkMode: "bridge", notesRepo: null,
    labels: { "com.docker.compose.project": "immich_remote_ml", "com.docker.compose.service": "immich-machine-learning", "com.docker.compose.project.working_dir": DIR, "com.docker.compose.project.config_files": FILE, ...extra },
    mounts: [{ type: "volume", source: "/var/lib/docker/volumes/model-cache/_data", destination: "/cache", name: "model-cache" }],
  }];
  const pulled = (ref: string) => (ref.endsWith("v3.5.0-cuda") ? "sha256:new" : ref.endsWith("v3.4.2-cuda") ? "sha256:old" : null);

  function request(labels: Record<string, string> = {}, archives: string[] = []) {
    const db = tempDb();
    addContainer(db, { name: "immich_machine_learning", host: "pc-console", repo: "ghcr.io/immich-app/immich-machine-learning", tag: "v3.4.2-cuda", tagKind: "fixed", version: "v3.4.2-cuda", notesRepo: "immich-app/immich", project: "immich_remote_ml" });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: "ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", digest: "sha256:e" }).run();
    const [req] = db.insert(updateRequest).values({ container: "immich_machine_learning", host: "pc-console", requestedBy: "g@x", status: "running", requestedAt: now, targetVersion: "v3.5.0-cuda" }).returning().all();
    const m = memHost({ files: { [FILE]: compose("v3.4.2-cuda") }, images: ["sha256:old"], infos: info(labels), pulled, archives });
    return { db, req, m };
  }
  const lookup = (m: ReturnType<typeof memHost>) => (name: string) => (name === "pc-console" ? m.host : untouched());
  const row = (db: ReturnType<typeof tempDb>, id: number) => db.select().from(updateRequest).where(eq(updateRequest.id, id)).get()!;

  test("[rh] C44: every effect goes through the remote host and no path of it is opened locally", async () => {
    const { db, req, m } = request();
    // init01's host is the one that must not be touched: no file, no Docker command there
    await runRequest(db, lookup(m), req, () => settings);
    expect(row(db, req.id).outcome).toBe("updated");
    expect(m.files.get(FILE)).toBe(compose("v3.5.0-cuda"));
    expect(m.log).toEqual(expect.arrayContaining([`copy ${FILE} ${FILE}.diun-dashboard.bak`, `write ${FILE}`]));
    // the SSH runner turns the same effects into commands on that machine
    const sent: string[] = [];
    const cfg = { address: "100.83.47.57", user: "guilherme", key: "/home/guilherme/.ssh/diun-dashboard-runner" };
    const r = sshRunner(cfg, (async (_c: string, args: string[]) => { sent.push(args.at(-1)!); return { stdout: "", stderr: "" }; }) as never);
    await r.exec("docker", ["compose", "-f", FILE, "pull", "it's"], { cwd: DIR });
    await r.read(FILE);
    await r.write(FILE, "x: 1\n");
    await r.copy(FILE, `${FILE}.bak`);
    await r.exists(FILE);
    expect(sent[0]).toBe(`cd '${DIR}' && 'docker' 'compose' '-f' '${FILE}' 'pull' 'it'\\''s'`);
    expect(sent.slice(1)).toEqual([`cat '${FILE}'`, `printf %s '${Buffer.from("x: 1\n").toString("base64")}' | base64 -d > '${FILE}'`, `cp -p '${FILE}' '${FILE}.bak'`, `test -e '${FILE}'`]);
    expect(quote("a b")).toBe("'a b'");
    expect(remoteCommand("docker", ["logs", "x"], { merge: true })).toBe("'docker' 'logs' 'x' 2>&1");
    expect(sshArgs(cfg, "true")).toEqual(expect.arrayContaining(["-i", cfg.key, "IdentitiesOnly=yes", "BatchMode=yes", "StrictHostKeyChecking=yes", "UserKnownHostsFile=/home/guilherme/.ssh/diun-dashboard-known_hosts", "guilherme@100.83.47.57", "true"]));
  });

  test("[rh] C45: the backup is written, measured and pruned on its own host", async () => {
    const archives = ["immich_machine_learning-20261101-000000.tar.gz", "immich_machine_learning-20261102-000000.tar.gz", "immich_machine_learning-20261103-000000.tar.gz"];
    const { db, req, m } = request({}, archives);
    const registry = createRegistry({ "pc-console": { address: "100.83.47.57", user: "guilherme", key: "/k", backupDir: "/home/guilherme/backups" } }, () => { throw new Error("no ssh in this test"); });
    expect(registry.settings("pc-console", { ...settings, backupDir: "/init01/backups" }).backupDir).toBe("/home/guilherme/backups");
    expect(registry.settings("init01", { ...settings, backupDir: "/init01/backups" }).backupDir).toBe("/init01/backups");
    await runRequest(db, lookup(m), req, (n) => registry.settings(n, settings));
    expect(m.log.find((l) => l.startsWith("backup"))).toMatch(/^backup volume:model-cache -> \/home\/guilherme\/backups\/immich_machine_learning-\d{8}-\d{6}\.tar\.gz limit 2048$/);
    expect(m.log).toContain("ls /home/guilherme/backups");
    // only the oldest goes: the two newest stay
    expect(m.log.filter((l) => l.startsWith("rm "))).toEqual(["rm /home/guilherme/backups/immich_machine_learning-20261101-000000.tar.gz"]);
    // measured on that host with the throwaway container, then archived there
    const calls: string[][] = [];
    const runner: Runner = { exec: async (cmd, args) => { calls.push([cmd, ...args]); return cmd === "docker" && args.includes("du") ? "12\t/in" : ""; }, exists: async () => false, read: async () => "", write: async () => {}, copy: async () => {}, list: async () => [], remove: async () => {} };
    await makeHost(runner).backup(["volume:model-cache"], "/home/guilherme/backups/x.tar.gz", 2048);
    expect(calls.map((c) => c.includes("du") ? "measure" : "archive")).toEqual(["measure", "archive"]);
    expect(calls[1].join(" ")).toContain("-v /home/guilherme/backups:/out");
    expect(row(db, req.id).backup).toMatch(/^\/home\/guilherme\/backups\/immich_machine_learning-/);
  });

  test("[rh] C46: the label diun-dashboard.backup=false skips the backup, any other value keeps it", async () => {
    for (const [value, skipped] of [["false", true], ["true", false], ["False", false], [undefined, false]] as const) {
      const { db, req, m } = request(value === undefined ? {} : { "diun-dashboard.backup": value });
      await runRequest(db, lookup(m), req, () => settings);
      expect(row(db, req.id).outcome).toBe("updated");
      expect(m.log.some((l) => l.startsWith("backup"))).toBe(!skipped);
      expect(row(db, req.id)).toMatchObject(skipped ? { backup: null, detail: "sem backup" } : { detail: null });
    }
  });

  test("[rh] C47: a host that stops answering fails before the start, and rolls back without retry during the update", async () => {
    // before the start
    const a = request();
    const dead = { ...a.m.host, listContainers: async () => { throw new Error("ssh: connect to host 100.83.47.57 port 22: Connection timed out"); } };
    await runRequest(a.db, () => dead, a.req, () => settings);
    expect(row(a.db, a.req.id)).toMatchObject({ outcome: "failed", detail: "pc-console não respondeu" });
    expect(a.m.files.get(FILE)).toBe(compose("v3.4.2-cuda"));
    // during the update: the host drops after the unit was stopped, so neither the new nor the old unit can be brought up
    const b = request();
    const m = memHost({ files: { [FILE]: compose("v3.4.2-cuda") }, images: ["sha256:old"], infos: info(), pulled, composeError: (args) => (args[0] === "up" ? "ssh: connection reset" : null) });
    await runRequest(b.db, () => m.host, b.req, () => settings);
    expect(row(b.db, b.req.id).outcome).toBe("rollback_unhealthy");
    // one attempt to bring it up and one to put the old one back, nothing more
    expect(m.log.filter((l) => l.startsWith("compose up"))).toHaveLength(2);
  });
});
