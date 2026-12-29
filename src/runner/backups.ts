import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { clearRequestedAt, finishClear } from "@/lib/backups";
import { updateRequest, type Db } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import type { Registry } from "./hosts";
import { archiveName } from "./unit";

/** Deletes, on every host, the archives made before the clean-up was asked for; only files named like an archive are touched. */
export async function clearBackups(db: Db, registry: Pick<Registry, "names" | "remote" | "ping" | "host" | "settings">): Promise<void> {
  const asked = clearRequestedAt(db);
  if (!asked) return;
  // an update that was running when the user asked may have finished its backup since: that one stays
  const cutoff = archiveName("", asked);
  let removed = 0;
  const problems: string[] = [];
  for (const name of registry.names) {
    // a silent host lists as an empty directory, which would read as "nothing to delete"
    if (registry.remote.includes(name) && !(await registry.ping(name))) {
      problems.push(`${name} não respondeu e os backups de lá continuam.`);
      continue;
    }
    const host = registry.host(name);
    const dir = registry.settings(name).backupDir;
    try {
      for (const f of await host.listFiles(dir)) {
        if (!/.-\d{8}-\d{6}\.tar\.gz$/.test(f) || f.slice(-cutoff.length) >= cutoff) continue;
        await host.remove(join(dir, f));
        // the rollback dialog must not promise a file that is gone
        db.update(updateRequest).set({ backup: null }).where(and(eq(updateRequest.host, name), eq(updateRequest.backup, join(dir, f)))).run();
        removed++;
      }
    } catch (e) {
      problems.push(`Falha ao apagar em ${name}; veja os Logs.`);
      logEvent(db, "error", "backup", `limpeza em ${name} falhou: ${(e as Error).message}`);
    }
  }
  const count = removed === 0 ? "Nenhum backup apagado." : removed === 1 ? "1 backup apagado." : `${removed} backups apagados.`;
  const result = [count, ...problems].join(" ");
  finishClear(db, result);
  logEvent(db, problems.length ? "warn" : "info", "backup", `limpeza: ${result}`);
}
