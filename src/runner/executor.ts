import { logEvent } from "@/lib/logs";
import { basename, join } from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { container, updateEvent, updateRequest, type Db } from "@/lib/db";
import { candidateFor } from "@/lib/candidates";
import { variantOf } from "@/lib/versions";
import { archiveName, archivesToPrune, backupSources, editComposeTags, resolveUnit, type ContainerInfo, type Unit } from "./unit";

export type ContainerState = { status: string; restarting: boolean; health: string | null };

export interface Host {
  listContainers(): Promise<ContainerInfo[]>;
  compose(dir: string, files: string[], args: string[]): Promise<void>;
  imageId(ref: string): Promise<string | null>;
  state(service: Unit, name: string): Promise<ContainerState | null>;
  tag(imageId: string, ref: string): Promise<void>;
  backup(sources: string[], outFile: string, limitMb: number): Promise<void>;
  listFiles(dir: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  copyFile(from: string, to: string): Promise<void>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export type Settings = { backupDir: string; backupLimitMb: number; healthTimeoutMs: number; stableMs: number; pollMs: number };
export const DEFAULT_SETTINGS: Settings = {
  backupDir: process.env.BACKUP_DIR ?? "/home/guilherme/diun-dashboard/backups",
  backupLimitMb: Number(process.env.BACKUP_LIMIT_MB ?? 2048),
  healthTimeoutMs: 180_000,
  stableMs: 20_000,
  pollMs: 5_000,
};

export type Req = typeof updateRequest.$inferSelect;
/** Which machine a request runs on: one `Host` for the tests, a lookup by name for the runner. */
export type HostLookup = Host | ((name: string) => Host);
export const hostFrom = (h: HostLookup, name: string): Host => (typeof h === "function" ? h(name) : h);

/** Oldest queued request, moved to running; null when none or when one already runs. */
export function claimNext(db: Db, now = new Date()): Req | null {
  return db.transaction((tx) => {
    if (tx.select().from(updateRequest).where(eq(updateRequest.status, "running")).get()) return null;
    const next = tx.select().from(updateRequest).where(eq(updateRequest.status, "queued")).orderBy(asc(updateRequest.id)).get();
    if (!next) return null;
    tx.update(updateRequest).set({ status: "running", startedAt: now }).where(and(eq(updateRequest.id, next.id), eq(updateRequest.status, "queued"))).run();
    return { ...next, status: "running", startedAt: now };
  });
}


const ERROR_OUTCOMES = new Set(["failed", "backup_failed", "rolled_back", "rollback_unhealthy"]);

/** One step of a request in the log: pull, backup, recreation, health check. */
export function step(db: Db, req: Req, name: string, result: string, ok = true) {
  logEvent(db, ok ? "info" : "error", "atualizacao", `${req.kind} #${req.id} ${req.host}/${req.container} · ${name}: ${result}`);
}

export function finish(db: Db, id: number, fields: Partial<Req>) {
  db.update(updateRequest).set({ status: "done", finishedAt: new Date(), ...fields, detail: fields.detail?.slice(0, 300) ?? null }).where(eq(updateRequest.id, id)).run();
  const r = db.select().from(updateRequest).where(eq(updateRequest.id, id)).get();
  if (r) logEvent(db, ERROR_OUTCOMES.has(fields.outcome ?? "") ? "error" : "info", "atualizacao", `${r.kind} #${r.id} ${r.host}/${r.container} · ${fields.outcome ?? "terminou"}`, fields.detail ?? undefined);
}

export async function healthy(host: Host, unit: Unit, s: Settings): Promise<boolean> {
  const deadline = host.now() + s.healthTimeoutMs;
  let stableSince: number | null = null;
  while (host.now() <= deadline) {
    let good = true;
    for (const m of unit.members) {
      const st = await host.state(unit, m.name);
      if (!st || st.status !== "running" || st.restarting || st.health === "starting" || st.health === "unhealthy") good = false;
    }
    if (good) {
      stableSince ??= host.now();
      if (host.now() - stableSince >= s.stableMs) return true;
    } else stableSince = null;
    await host.sleep(s.pollMs);
  }
  return false;
}

/** What a rollback needs, saved in `previous` before anything is touched so a restarted runner can undo a half-done update. */
export type Recovery = { images: Record<string, string>; tag: string | null; refs: Record<string, string>; dir: string; files: string[]; services: string[]; dependents?: string[]; edited: string[] };

export async function filesPresent(host: Host, files: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) if (await host.exists(f)) out.push(f);
  return out;
}

export const BAK = ".diun-dashboard.bak";

/** Puts the unit back on its previous images and compose file and recreates it. */
export async function rollback(host: Host, r: Recovery) {
  for (const f of r.edited) if (await host.exists(`${f}${BAK}`)) await host.copyFile(`${f}${BAK}`, f);
  for (const [name, id] of Object.entries(r.images)) await host.tag(id, r.refs[name]);
  await host.compose(r.dir, r.files, ["up", "-d", "--no-deps", "--pull", "never", "--force-recreate", ...r.services]);
  await recreateDependents(host, r.dir, r.files, r.dependents ?? []);
}

/** A container on `network_mode: service:<x>` keeps the namespace of the old <x>: it must be recreated, a restart fails. */
export async function recreateDependents(host: Host, dir: string, files: string[], dependents: string[]) {
  if (dependents.length) await host.compose(dir, files, ["up", "-d", "--no-deps", "--pull", "never", "--force-recreate", ...dependents]);
}

export const unitOf = (r: Recovery, members: string[]): Unit => ({ dir: r.dir, files: r.files, services: r.services, members: members.map((name) => ({ name })) }) as unknown as Unit;

/**
 * A request still `running` when the runner starts was cut off (redeploy, crash, power loss): its unit may be stopped
 * or half-updated, so it is rolled back from the saved state. With no saved state nothing had been touched yet.
 */
export async function recoverInterrupted(db: Db, hosts: HostLookup, s: Settings = DEFAULT_SETTINGS): Promise<number> {
  const stuck = db.select().from(updateRequest).where(eq(updateRequest.status, "running")).all();
  for (const req of stuck) {
    logEvent(db, "warn", "atualizacao", `${req.kind} #${req.id} ${req.host}/${req.container} · interrompido; recuperando ao iniciar o runner`);
    const r = req.previous ? (JSON.parse(req.previous) as Partial<Recovery>) : null;
    if (!r?.dir) {
      finish(db, req.id, { outcome: "failed", detail: "interrupted" });
      continue;
    }
    const rec = r as Recovery;
    const host = hostFrom(hosts, req.host);
    try {
      await rollback(host, rec);
      // an interrupted manual rollback returns the unit to the state before it; `rolled_back` is reserved for the automatic one
      if (req.kind === "rollback") {
        finish(db, req.id, { outcome: "failed", detail: "interrupted" });
        continue;
      }
      const back = await healthy(host, unitOf(rec, Object.keys(rec.images)), s);
      finish(db, req.id, back
        ? { outcome: "rolled_back", detail: "A atualização foi interrompida (runner reiniciado); a versão anterior foi restaurada." }
        : { outcome: "rollback_unhealthy", detail: "A atualização foi interrompida e a versão anterior foi restaurada, mas não passou no health check." });
    } catch (e) {
      finish(db, req.id, { outcome: "rollback_unhealthy", detail: `A atualização foi interrompida e a restauração falhou: ${(e as Error).message}` });
    }
  }
  return stuck.length;
}

/** `refresh` re-runs the inventory before `done` is written, so the page never sees `done` with the old version still listed. */
export async function processRequest(db: Db, host: Host, req: Req, s: Settings = DEFAULT_SETTINGS, refresh?: () => Promise<unknown>): Promise<void> {
  const done = async (fields: Partial<Req>) => {
    await refresh?.().catch(() => undefined);
    finish(db, req.id, fields);
  };
  const edited: string[] = [];
  const restoreFiles = async () => { for (const f of edited) await host.copyFile(`${f}${BAK}`, f); };
  let recovery: Recovery | null = null;
  const save = () => db.update(updateRequest).set({ previous: JSON.stringify(recovery) }).where(eq(updateRequest.id, req.id)).run();
  let stopped = false;
  try {
    const notes = new Map(db.select().from(container).where(eq(container.host, req.host)).all().map((c) => [c.name, c]));
    const listed = await host.listContainers().catch(() => null);
    if (!listed) return await done({ outcome: "failed", detail: `${req.host} não respondeu` });
    const infos = listed.map((c) => ({ ...c, notesRepo: notes.get(c.name)?.notesRepo ?? null }));
    const unit = resolveUnit(infos, req.container);
    if (!unit) return await done({ outcome: "failed", detail: "Container não encontrado ou sem compose." });
    db.update(updateRequest).set({ unit: JSON.stringify(unit.services) }).where(eq(updateRequest.id, req.id)).run();

    const before = unit.members.map((m) => ({ name: m.name, ref: m.image, imageId: m.imageId }));
    // the target is worked out now, not when the user clicked: a newer tag may have arrived meanwhile
    const row = notes.get(req.container);
    const target = row?.tagKind === "fixed" ? (candidateFor(row, db.select().from(updateEvent).all(), new Date(host.now()))?.to ?? req.targetVersion) : null;
    const fixed = !!target;
    // `-cuda` is part of what the container is: a tag without it would silently swap the GPU image for the CPU one
    if (fixed && variantOf(target!) !== variantOf(before[0].ref.split(":").pop()!)) return await done({ outcome: "failed", detail: `A tag ${target} tem outra variante que a instalada; nada mudou.` });
    if (fixed && target !== req.targetVersion) db.update(updateRequest).set({ targetVersion: target }).where(eq(updateRequest.id, req.id)).run();
    const newRef = (ref: string) => (fixed ? ref.replace(/:[^:/@]+$/, "") + ":" + target : ref);
    recovery = {
      images: Object.fromEntries(before.map((b) => [b.name, b.imageId])), tag: fixed ? before[0].ref.split(":").pop()! : null,
      refs: Object.fromEntries(before.map((b) => [b.name, b.ref])), dir: unit.dir, files: unit.files, services: unit.services, dependents: unit.dependents, edited,
    };
    save();
    if (fixed) {
      for (const f of await filesPresent(host, unit.files)) {
        const text = await host.readFile(f);
        const next = editComposeTags(text, unit.services, target!);
        if (next === text) continue;
        await host.copyFile(f, `${f}${BAK}`);
        // recorded before the write: a restart between the two restores an unchanged file, never misses an edited one
        edited.push(f);
        save();
        await host.writeFile(f, next);
      }
    }
    const services = unit.services;
    await host.compose(unit.dir, unit.files, ["pull", ...services]);
    const changed: string[] = [];
    for (const b of before) if ((await host.imageId(newRef(b.ref))) !== b.imageId) changed.push(b.name);
    step(db, req, "pull", changed.length ? `imagem nova de ${changed.join(", ")}` : "sem imagem nova");
    if (!changed.length) {
      await restoreFiles();
      return await done({ outcome: "no_update", detail: "O pull não trouxe imagem nova." });
    }

    const stamp = new Date(host.now());
    const archive = join(s.backupDir, archiveName(req.container, stamp));
    stopped = true;
    await host.compose(unit.dir, unit.files, ["stop", ...services]);
    // a service can opt out of the backup (AD-011), e.g. a model cache that is downloaded again; the user can for one request (AD-016)
    const noBackup = req.skipBackup || unit.members.some((m) => m.labels["diun-dashboard.backup"] === "false");
    const sources = noBackup ? [] : backupSources(unit);
    try {
      if (sources.length) await host.backup(sources, archive, s.backupLimitMb);
    } catch (e) {
      await restoreFiles();
      for (const b of before) await host.tag(b.imageId, b.ref);
      await host.compose(unit.dir, unit.files, ["start", ...services]);
      step(db, req, "backup", (e as Error).message, false);
      return await done({ outcome: "backup_failed", detail: (e as Error).message });
    }
    const backup = sources.length ? archive : null;
    step(db, req, "backup", backup ? basename(backup) : "dispensado");
    if (backup) for (const old of archivesToPrune(await host.listFiles(s.backupDir), req.container)) await host.remove(join(s.backupDir, old));

    await host.compose(unit.dir, unit.files, ["up", "-d", "--no-deps", "--pull", "never", ...services]);
    await recreateDependents(host, unit.dir, unit.files, unit.dependents);
    step(db, req, "recriação", services.join(", "));
    const previous = JSON.stringify({ images: Object.fromEntries(before.map((b) => [b.name, b.imageId])), tag: fixed ? before[0].ref.split(":").pop() : null });
    const up = await healthy(host, unit, s);
    step(db, req, "health check", up ? "passou" : "falhou", up);
    if (up) return await done({ outcome: "updated", backup, previous, ...(noBackup ? { detail: "sem backup" } : {}) });

    await restoreFiles();
    await rollback(host, recovery);
    const back = await healthy(host, unit, s);
    step(db, req, "health check após rollback", back ? "passou" : "falhou", back);
    const name = backup ? basename(backup) : "sem backup";
    return await done(back
      ? { outcome: "rolled_back", backup, previous, detail: `A nova imagem falhou no health check; a versão anterior está rodando. Backup: ${name}` }
      : { outcome: "rollback_unhealthy", backup, previous, detail: `A versão anterior foi restaurada mas não passou no health check. Backup: ${name}` });
  } catch (e) {
    const msg = (e as Error).message;
    // a half-done update must not leave the compose file pointing at a tag that is not running
    await restoreFiles();
    if (!stopped || !recovery) return await done({ outcome: "failed", detail: msg });
    // the unit was stopped or half-updated: put the previous version back up before reporting
    const previous = JSON.stringify({ images: recovery.images, tag: recovery.tag });
    try {
      await rollback(host, recovery);
      const back = await healthy(host, unitOf(recovery, Object.keys(recovery.images)), s);
      return await done(back
        ? { outcome: "rolled_back", previous, detail: `Erro no meio da atualização (${msg}); a versão anterior está rodando.` }
        : { outcome: "rollback_unhealthy", previous, detail: `Erro no meio da atualização (${msg}); a versão anterior foi restaurada mas não passou no health check.` });
    } catch (e2) {
      return await done({ outcome: "rollback_unhealthy", previous, detail: `Erro no meio da atualização (${msg}) e a restauração falhou: ${(e2 as Error).message}` });
    }
  }
}
