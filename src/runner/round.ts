import type { Db } from "@/lib/db";
import { logEvent, pruneLogs } from "@/lib/logs";

/** One inventory round: prunes the old logs first, then logs what it did, or why it failed. The error goes on to the caller. */
export async function inventoryRound(db: Db, names: string[], run: () => Promise<{ containers: number; analyses: number }>): Promise<void> {
  const t0 = Date.now();
  pruneLogs(db);
  try {
    const { containers, analyses } = await run();
    logEvent(db, "info", "inventario", `${names.join(", ")}: ${containers} containers, ${analyses} análises, ${Date.now() - t0} ms`);
  } catch (e) {
    logEvent(db, "error", "inventario", `${names.join(", ")}: inventário falhou: ${(e as Error).message}`, (e as Error).stack);
    throw e;
  }
}
