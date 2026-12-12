import type { Db } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import { hostFrom, processRequest, type HostLookup, type Req, type Settings } from "./executor";
import { processRollback } from "./rollback";

/** Runs one claimed request on the host it names, as an update or as a rollback. */
export async function runRequest(db: Db, hosts: HostLookup, req: Req, settingsFor: (host: string) => Settings, refresh?: () => Promise<unknown>): Promise<void> {
  logEvent(db, "info", "atualizacao", `${req.kind} #${req.id} ${req.host}/${req.container} · pedido iniciado`);
  const host = hostFrom(hosts, req.host);
  const run = req.kind === "rollback" ? processRollback : processRequest;
  await run(db, host, req, settingsFor(req.host), refresh);
}
