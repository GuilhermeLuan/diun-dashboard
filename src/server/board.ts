import { desc, eq, like, max } from "drizzle-orm";
import { container, dismissal, host, releaseAnalysis, setting, updateEvent, updateRequest, type Db } from "@/lib/db";
import { LOCAL_HOST } from "@/lib/hosts";
import { buildBoard, headerLine, summarize, type UnitRow } from "@/lib/candidates";
import { logEvent } from "@/lib/logs";

export function loadBoard(db: Db, now = new Date()) {
  const containers = db.select().from(container).all();
  const requests = db.select().from(updateRequest).all();
  const built = buildBoard(containers, db.select().from(updateEvent).all(), db.select().from(releaseAnalysis).all(), requests, now, db.select().from(host).all());
  const skipped = new Set(db.select().from(dismissal).all().map((d) => `${d.unitKey}\0${d.toVersion}`));
  const keep = (r: UnitRow) => !skipped.has(`${r.key}\0${r.candidate.toVersion}`);
  const board = { pending: built.pending.filter(keep), noticeOnly: built.noticeOnly.filter(keep) };
  return { board, summary: summarize(board), header: headerLine(containers, requests, now), reanalyzing: reanalyzing(db) };
}

/** Finished requests, newest first; a queued or running one lives on its dashboard row. */
export function loadHistory(db: Db, limit = 100) {
  return db.select().from(updateRequest).where(eq(updateRequest.status, "done")).orderBy(desc(updateRequest.id)).limit(limit).all();
}

/** Skips the version a container's row currently offers. Returns false when there is no such row. */
export function dismissVersion(db: Db, containerName: unknown, by: string, now = new Date(), host = LOCAL_HOST): boolean {
  const { board } = loadBoard(db, now);
  const row = typeof containerName === "string" ? [...board.pending, ...board.noticeOnly].find((r) => r.host === host && r.containers.includes(containerName)) : undefined;
  if (!row) return false;
  db.insert(dismissal).values({ unitKey: row.key, toVersion: row.candidate.toVersion, dismissedBy: by, dismissedAt: now }).onConflictDoNothing().run();
  return true;
}

const INVENTORY_KEY = "inventory_requested_at";

export function requestInventory(db: Db, now = new Date()) {
  db.insert(setting).values({ key: INVENTORY_KEY, value: String(now.getTime()) }).onConflictDoUpdate({ target: setting.key, set: { value: String(now.getTime()) } }).run();
}

/** Asked-for time of an inventory the runner has not done yet, or null. */
export function inventoryPending(db: Db): number | null {
  const asked = Number(db.select().from(setting).where(eq(setting.key, INVENTORY_KEY)).get()?.value ?? 0);
  const last = db.select({ at: max(container.refreshedAt) }).from(container).get()?.at?.getTime() ?? 0;
  return asked > last ? asked : null;
}

const REANALYZE = "reanalyze:";

/** Unit keys whose analysis was asked again and is not done yet. */
export const reanalyzing = (db: Db): Set<string> => new Set(db.select().from(setting).where(like(setting.key, `${REANALYZE}%`)).all().map((s) => s.key.slice(REANALYZE.length)));

/** Rows whose last analysis failed, the ones "Reanalisar falhas" redoes. */
export const failedRows = (board: { pending: UnitRow[]; noticeOnly: UnitRow[] }) => [...board.pending, ...board.noticeOnly].filter((r) => r.analysis?.reason === "fetch_failed");

/** Asks the runner to analyse a row again, or every failed one. One request per row: a second ask while it is open changes nothing. */
export function requestReanalysis(db: Db, target: { container?: unknown; host?: string; failed?: boolean }, by: string, now = new Date()): { ok: true; requested: number } | { ok: false } {
  const { board } = loadBoard(db, now);
  const all = [...board.pending, ...board.noticeOnly];
  const rows = target.failed ? failedRows(board) : all.filter((r) => r.host === (target.host ?? LOCAL_HOST) && typeof target.container === "string" && r.containers.includes(target.container));
  if (!rows.length && !target.failed) return { ok: false };
  for (const r of rows) {
    const added = db.insert(setting).values({ key: `${REANALYZE}${r.key}`, value: String(now.getTime()) }).onConflictDoNothing().run().changes;
    if (added) logEvent(db, "info", "analise", `${r.host}/${r.primary.name} ${r.candidate.from.split(" (")[0]}→${r.candidate.toVersion} · reanálise pedida por ${by}`);
  }
  return { ok: true, requested: rows.length };
}

/** The oldest open request, if any. */
export const nextReanalysis = (db: Db): string | null => [...reanalyzing(db)][0] ?? null;

export const finishReanalysis = (db: Db, key: string) => void db.delete(setting).where(eq(setting.key, `${REANALYZE}${key}`)).run();
