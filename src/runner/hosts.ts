import { logEvent } from "@/lib/logs";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { host as hostTable, type Db } from "@/lib/db";
import { LOCAL_HOST } from "@/lib/hosts";
import { dockerHost, dockerReader, makeHost, makeReader, type Runner } from "./docker";
import { DEFAULT_SETTINGS, type Host, type Settings } from "./executor";
import type { InventoryReader } from "./inventory";
import { sshRunner, type HostConfig } from "./ssh";

export function loadHostsConfig(path: string | URL): Record<string, HostConfig> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, HostConfig>;
}

/** Every machine the runner acts on: init01 through its socket, the declared ones over SSH. Only the runner builds this (AD-010). */
export interface Registry {
  names: string[];
  remote: string[];
  host(name: string): Host;
  reader(name: string): InventoryReader;
  ping(name: string): Promise<boolean>;
  settings(name: string, base?: Settings): Settings;
}

export function createRegistry(config: Record<string, HostConfig>, runnerFor: (cfg: HostConfig) => Runner = sshRunner): Registry {
  const runners = new Map<string, Runner>();
  const runner = (name: string) => {
    const cfg = config[name];
    if (!cfg) throw new Error(`host ${name} não está declarado`);
    if (!runners.has(name)) runners.set(name, runnerFor(cfg));
    return runners.get(name)!;
  };
  const remote = Object.keys(config).filter((n) => n !== LOCAL_HOST);
  return {
    names: [LOCAL_HOST, ...remote],
    remote,
    host: (name) => (name === LOCAL_HOST ? dockerHost : makeHost(runner(name))),
    reader: (name) => (name === LOCAL_HOST ? dockerReader : makeReader(runner(name))),
    ping: (name) => runner(name).exec("true", []).then(() => true, () => false),
    settings: (name, base = DEFAULT_SETTINGS) => ({ ...base, ...(name !== LOCAL_HOST && config[name]?.backupDir ? { backupDir: config[name].backupDir } : {}) }),
  };
}

/** A host that does not answer keeps its rows; `checked_at` is when it first stopped answering, so the page can say "desde". */
export function setReachable(db: Db, name: string, reachable: boolean, now: Date) {
  const prev = db.select().from(hostTable).where(eq(hostTable.name, name)).get();
  if (prev && !prev.reachable && !reachable) return;
  if (prev ? prev.reachable !== reachable : !reachable) logEvent(db, reachable ? "info" : "warn", "host", `${name} ${reachable ? "voltou" : "ficou offline"}`);
  db.insert(hostTable).values({ name, reachable, checkedAt: now }).onConflictDoUpdate({ target: hostTable.name, set: { reachable, checkedAt: now } }).run();
}

/** One probe pass over the remote hosts (every 5 minutes): silence marks a host offline, an answer after silence brings it back and runs its inventory. */
export async function probeHosts(db: Db, registry: Pick<Registry, "remote" | "ping">, now: Date, onBack: (name: string) => Promise<unknown>): Promise<void> {
  for (const name of registry.remote) {
    const ok = await registry.ping(name).catch(() => false);
    const prev = db.select().from(hostTable).where(eq(hostTable.name, name)).get();
    if (!ok) { setReachable(db, name, false, now); continue; }
    setReachable(db, name, true, now);
    if (prev && !prev.reachable) await onBack(name).catch(() => undefined);
  }
}
