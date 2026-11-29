import { readFileSync } from "node:fs";
import { db } from "@/lib/db";
import { inventoryPending } from "@/server/board";
import { analyzePending } from "./analyzer";
import { dockerHost, dockerReader } from "./docker";
import { claimNext, processRequest, recoverInterrupted } from "./executor";
import { runInventory } from "./inventory";

const SIX_HOURS = 6 * 3_600_000;
const upstreams = JSON.parse(readFileSync(new URL("../../config/upstreams.json", import.meta.url), "utf8")) as Record<string, string>;
const selfProject = process.env.DASHBOARD_PROJECT ?? "diun-dashboard";
const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

async function refresh() {
  const n = await runInventory(db(), dockerReader, { upstreams, selfProject });
  const calls = await analyzePending(db(), fetch, new Date(), { retryFailed: true });
  log(`inventory: ${n} containers, ${calls} analyses`);
}

async function main() {
  // a redeploy or crash mid-update leaves the unit stopped or half-updated: put it back before anything else
  const interrupted = await recoverInterrupted(db(), dockerHost).catch((e) => (log(`recovery failed: ${e.message}`), 0));
  if (interrupted) log(`recovered ${interrupted} interrupted request(s)`);
  await refresh().catch((e) => log(`inventory failed: ${e.message}`));
  let lastRefresh = Date.now();
  for (;;) {
    const req = claimNext(db());
    if (req) {
      log(`update ${req.id} ${req.container}: start`);
      await processRequest(db(), dockerHost, req, undefined, refresh);
      // processRequest already re-ran the inventory before writing done
      log(`update ${req.id} ${req.container}: done`);
      lastRefresh = Date.now();
    } else if (Date.now() - lastRefresh >= SIX_HOURS || inventoryPending(db())) {
      await refresh().catch((e) => log(`inventory failed: ${e.message}`));
      lastRefresh = Date.now();
    } else {
      // pick new notices' analyses up between inventories
      await analyzePending(db()).catch(() => 0);
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }
}

main();
