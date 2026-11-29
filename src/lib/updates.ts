import { desc, eq, inArray } from "drizzle-orm";
import { container, updateRequest, type Db } from "./db";
import { unitKey, updatesToday, type ContainerRow } from "./candidates";

export const DAILY_LIMIT = Number(process.env.DAILY_LIMIT ?? 10);

type Err = { error: string; message: string };
export type RequestResult =
  | { status: 202; body: { id: number; container: string; status: string; requested_at: string } }
  | { status: 409; body: Err & { request: PublicRequest } }
  | { status: 422 | 429; body: Err };

export type PublicRequest = { id: number; container: string; status: string; outcome: string | null; detail: string | null; backup: string | null; finished_at: string | null };

export function toPublic(r: typeof updateRequest.$inferSelect): PublicRequest {
  return { id: r.id, container: r.container, status: r.status, outcome: r.outcome, detail: r.detail, backup: r.backup, finished_at: r.finishedAt?.toISOString() ?? null };
}

/** Names of the containers that move with `name` (Key decision 2): same project, same notes_repo. */
export function unitOf(all: ContainerRow[], name: string): string[] {
  const c = all.find((x) => x.name === name);
  if (!c) return [];
  return all.filter((x) => unitKey(x) === unitKey(c)).map((x) => x.name);
}

export function requestUpdate(
  db: Db,
  name: unknown,
  requestedBy: string,
  opts: { analysisId?: number | null; targetVersion?: string | null } = {},
  now = new Date(),
): RequestResult {
  const all = db.select().from(container).all();
  const target = typeof name === "string" ? all.find((c) => c.name === name) : undefined;
  if (!target || !target.updatable) {
    return { status: 422, body: { error: "not_updatable", message: "Este container não pode ser atualizado pelo dashboard." } };
  }
  return db.transaction((tx) => {
    const unit = unitOf(all, target.name);
    const busy = tx.select().from(updateRequest).where(inArray(updateRequest.container, unit)).orderBy(desc(updateRequest.id)).all()
      .find((r) => r.status === "queued" || r.status === "running");
    if (busy) return { status: 409 as const, body: { error: "already_queued", message: "Já existe uma atualização em andamento para este serviço.", request: toPublic(busy) } };
    const base = { container: target.name, requestedBy, requestedAt: now, analysisId: opts.analysisId ?? null, targetVersion: opts.targetVersion ?? null, fromVersion: target.version };
    if (updatesToday(tx.select().from(updateRequest).all(), now) >= DAILY_LIMIT) {
      tx.insert(updateRequest).values({ ...base, status: "refused", outcome: "refused", detail: "Limite diário de atualizações atingido.", finishedAt: now }).run();
      return { status: 429 as const, body: { error: "daily_limit", message: "Limite diário de atualizações atingido." } };
    }
    const [row] = tx.insert(updateRequest).values({ ...base, status: "queued" }).returning().all();
    return { status: 202 as const, body: { id: row.id, container: row.container, status: row.status, requested_at: row.requestedAt.toISOString() } };
  });
}

export function getRequest(db: Db, id: number): PublicRequest | null {
  const r = db.select().from(updateRequest).where(eq(updateRequest.id, id)).get();
  return r ? toPublic(r) : null;
}
