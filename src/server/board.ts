import { desc, eq } from "drizzle-orm";
import { container, releaseAnalysis, updateEvent, updateRequest, type Db } from "@/lib/db";
import { buildBoard, headerLine, summarize } from "@/lib/candidates";

export function loadBoard(db: Db, now = new Date()) {
  const containers = db.select().from(container).all();
  const requests = db.select().from(updateRequest).all();
  const board = buildBoard(containers, db.select().from(updateEvent).all(), db.select().from(releaseAnalysis).all(), requests, now);
  return { board, summary: summarize(board), header: headerLine(containers, requests, now) };
}

/** Finished requests, newest first; a queued or running one lives on its dashboard row. */
export function loadHistory(db: Db, limit = 100) {
  return db.select().from(updateRequest).where(eq(updateRequest.status, "done")).orderBy(desc(updateRequest.id)).limit(limit).all();
}
