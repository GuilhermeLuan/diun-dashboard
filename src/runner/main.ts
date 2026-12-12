import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { db, host as hostTable } from "@/lib/db";
import { inventoryPending } from "@/server/board";
import { analyzePending, reanalyzeNext } from "./analyzer";
import { runRequest } from "./dispatch";
import { claimNext, recoverInterrupted } from "./executor";
import { createRegistry, loadHostsConfig, probeHosts, setReachable } from "./hosts";
import { runInventories } from "./inventory";
import { markRollbackReady } from "./rollback";

const SIX_HOURS = 6 * 3_600_000;
const FIVE_MINUTES = 5 * 60_000;
const upstreams = JSON.parse(readFileSync(new URL("../../config/upstreams.json", import.meta.url), "utf8")) as Record<string, string>;
const registry = createRegistry(loadHostsConfig(new URL("../../config/hosts.json", import.meta.url)));
const hostFor = (name: string) => registry.host(name);
const selfProject = process.env.DASHBOARD_PROJECT ?? "diun-dashboard";
const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

/** Reads the given hosts (all by default), analyses what is pending and records which updates can still be undone. */
async function refresh(names = registry.names) {
  const n = await runInventories(db(), names.map((name) => ({ name, reader: registry.reader(name) })), { upstreams, selfProject }, new Date(), (name, ok, at) => setReachable(db(), name, ok, at));
  const calls = await analyzePending(db(), fetch, new Date(), { retryFailed: true });
  const answering = registry.names.filter((name) => db().select().from(hostTable).where(eq(hostTable.name, name)).get()?.reachable !== false);
  await markRollbackReady(db(), hostFor, answering).catch((e) => log(`rollback check failed: ${e.message}`));
  log(`inventory ${names.join(", ")}: ${n} containers, ${calls} analyses`);
}

async function main() {
  // a redeploy or crash mid-update leaves the unit stopped or half-updated: put it back before anything else
  const interrupted = await recoverInterrupted(db(), hostFor).catch((e) => (log(`recovery failed: ${e.message}`), 0));
  if (interrupted) log(`recovered ${interrupted} interrupted request(s)`);
  await refresh().catch((e) => log(`inventory failed: ${e.message}`));
  let lastRefresh = Date.now();
  let lastProbe = Date.now();
  for (;;) {
    const req = claimNext(db());
    if (req) {
      log(`${req.kind} ${req.id} ${req.host}/${req.container}: start`);
      await runRequest(db(), hostFor, req, (name) => registry.settings(name), () => refresh([req.host]));
      // the request already re-ran the inventory of its host before writing done
      log(`${req.kind} ${req.id} ${req.host}/${req.container}: done`);
      lastRefresh = Date.now();
    } else if (Date.now() - lastRefresh >= SIX_HOURS || inventoryPending(db())) {
      await refresh().catch((e) => log(`inventory failed: ${e.message}`));
      lastRefresh = Date.now();
    } else if (Date.now() - lastProbe >= FIVE_MINUTES) {
      // a power cut shows within minutes, and a host that is back is read at once
      await probeHosts(db(), registry, new Date(), (name) => refresh([name])).catch((e) => log(`probe failed: ${e.message}`));
      lastProbe = Date.now();
    } else {
      // a row asked for again goes first, one per turn, so the loop sees a queued update before the next one
      if (!(await reanalyzeNext(db()).catch(() => false))) {
        // pick new notices' analyses up between inventories
        await analyzePending(db()).catch(() => 0);
        await new Promise((r) => setTimeout(r, 5_000));
      }
    }
  }
}

main();
