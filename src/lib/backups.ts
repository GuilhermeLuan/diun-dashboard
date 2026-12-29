import { eq } from "drizzle-orm";
import { setting, type Db } from "@/lib/db";

const LIMIT = "backup_limit_mb";
const CLEAR = "backups_clear_requested_at";
const CLEARED = "backups_cleared";

const read = (db: Db, key: string) => db.select().from(setting).where(eq(setting.key, key)).get()?.value ?? null;
const put = (db: Db, key: string, value: string) => void db.insert(setting).values({ key, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();

const MIN_GB = 1;
// shortcut: the archive command is cut at 15 min (`localRunner.exec`), raise that timeout before raising this
const MAX_GB = 20;

/** The limit chosen on the Configurações tab, else `BACKUP_LIMIT_MB`, else 2 GB. Measured before compression. */
export const backupLimitMb = (db: Db): number => Number(read(db, LIMIT) ?? process.env.BACKUP_LIMIT_MB ?? 2048);

export function saveBackupLimit(db: Db, gb: unknown): { ok: boolean; message: string } {
  if (typeof gb !== "number" || !(gb >= MIN_GB && gb <= MAX_GB)) return { ok: false, message: `Use um limite entre ${MIN_GB} e ${MAX_GB} GB.` };
  put(db, LIMIT, String(Math.round(gb * 1024)));
  return { ok: true, message: "Limite salvo." };
}

/** Asked-for time of a clean-up the runner has not done yet, or null. */
export const clearRequestedAt = (db: Db): Date | null => {
  const at = read(db, CLEAR);
  return at ? new Date(Number(at)) : null;
};

export const requestClear = (db: Db, now = new Date()) => put(db, CLEAR, String(now.getTime()));

export function finishClear(db: Db, result: string) {
  put(db, CLEARED, result);
  db.delete(setting).where(eq(setting.key, CLEAR)).run();
}

export type BackupView = { limitGb: number; clearing: boolean; cleared: string | null };

export const backupView = (db: Db): BackupView => ({
  limitGb: Number((backupLimitMb(db) / 1024).toFixed(1)),
  clearing: clearRequestedAt(db) !== null,
  cleared: read(db, CLEARED),
});
