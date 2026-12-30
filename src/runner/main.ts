import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { backupLimitMb } from "@/lib/backups";
import { db, host as hostTable } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import { inventoryPending } from "@/server/board";
import { analyzePending, reanalyzeNext } from "./analyzer";
import { clearBackups } from "./backups";
import { runRequest } from "./dispatch";
import { claimNext, recoverInterrupted } from "./executor";
import { dispatchEmails } from "./email";
import { createRegistry, loadHostsConfig, probeHosts, setReachable } from "./hosts";
import { runInventories } from "./inventory";
import { markRollbackReady } from "./rollback";
import { inventoryRound } from "./round";

const SIX_HOURS = 6 * 3_600_000;
const FIVE_MINUTES = 5 * 60_000;
const upstreams = JSON.parse(readFileSync(new URL("../../config/upstreams.json", import.meta.url), "utf8")) as Record<string, string>;
const registry = createRegistry(loadHostsConfig(new URL("../../config/hosts.json", import.meta.url)));
const hostFor = (name: string) => registry.host(name);
const selfProject = process.env.DASHBOARD_PROJECT ?? "diun-dashboard";
const log = (area: Parameters<typeof logEvent>[2], msg: string, level: Parameters<typeof logEvent>[1] = "info", detail?: string) => logEvent(db(), level, area, msg, detail);
const failure = (area: Parameters<typeof logEvent>[2], what: string) => (e: Error) => log(area, `${what}: ${e.message}`, "error", e.stack);

/** Reads the given hosts (all by default), analyses what is pending and records which updates can still be undone. */
async function refresh(names = registry.names) {
  await inventoryRound(db(), names, async () => {
    const containers = await runInventories(db(), names.map((name) => ({ name, reader: registry.reader(name) })), { upstreams, selfProject }, new Date(), (name, ok, at) => setReachable(db(), name, ok, at));
    const analyses = await analyzePending(db(), fetch, new Date(), { retryFailed: true });
    const answering = registry.names.filter((name) => db().select().from(hostTable).where(eq(hostTable.name, name)).get()?.reachable !== false);
    await markRollbackReady(db(), hostFor, answering).catch(failure("inventario", "verificação de rollback falhou"));
    return { containers, analyses };
  });
}

async function main() {
  // a redeploy or crash mid-update leaves the unit stopped or half-updated: put it back before anything else
  await recoverInterrupted(db(), hostFor).catch(failure("atualizacao", "recuperação de pedidos interrompidos falhou"));
  await refresh().catch(() => undefined);
  let lastRefresh = Date.now();
  let lastProbe = Date.now();
  for (;;) {
    // before a queued update, so the wait on the page is short
    await clearBackups(db(), registry).catch(failure("backup", "limpeza dos backups falhou"));
    const req = claimNext(db());
    if (req) {
      await runRequest(db(), hostFor, req, (name) => ({ ...registry.settings(name), backupLimitMb: backupLimitMb(db()) }), () => refresh([req.host]));
      // the request already re-ran the inventory of its host before writing done
      lastRefresh = Date.now();
    } else if (Date.now() - lastRefresh >= SIX_HOURS || inventoryPending(db())) {
      await refresh().catch(() => undefined);
      lastRefresh = Date.now();
    } else if (Date.now() - lastProbe >= FIVE_MINUTES) {
      // a power cut shows within minutes, and a host that is back is read at once
      await probeHosts(db(), registry, new Date(), (name) => refresh([name])).catch(failure("host", "sondagem dos hosts falhou"));
      lastProbe = Date.now();
    } else {
      // notices go before the next wait so new Diun updates and finished analyses reach the inbox promptly
      await dispatchEmails(db()).catch(failure("email", "envio de avisos falhou"));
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
