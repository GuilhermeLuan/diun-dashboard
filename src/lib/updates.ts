import { and, desc, eq, inArray } from "drizzle-orm";
import { container, host as hostTable, updateRequest, type Db } from "./db";
import { hostOf, unitKey, type ContainerRow } from "./candidates";
import { LOCAL_HOST } from "./hosts";
import { rollbackVerdict } from "./rollback";

type Err = { error: string; message: string };
export type RequestResult =
  | { status: 202; body: { id: number; container: string; status: string; requested_at: string } }
  | { status: 409; body: Err & { request: PublicRequest } }
  | { status: 422; body: Err }
  | { status: 404; body: Err };

export type PublicRequest = { id: number; container: string; status: string; outcome: string | null; detail: string | null; backup: string | null; finished_at: string | null };

export function toPublic(r: typeof updateRequest.$inferSelect): PublicRequest {
  return { id: r.id, container: r.container, status: r.status, outcome: r.outcome, detail: r.detail, backup: r.backup, finished_at: r.finishedAt?.toISOString() ?? null };
}

/** Names of the containers that move with `name` (Key decision 2): same project, same notes_repo. */
export function unitOf(all: ContainerRow[], name: string, host: string = LOCAL_HOST): string[] {
  const c = all.find((x) => x.name === name && hostOf(x) === host);
  if (!c) return [];
  return all.filter((x) => unitKey(x) === unitKey(c)).map((x) => x.name);
}

export function requestUpdate(
  db: Db,
  name: unknown,
  requestedBy: string,
  opts: { analysisId?: number | null; targetVersion?: string | null; host?: string; skipBackup?: boolean } = {},
  now = new Date(),
): RequestResult {
  const all = db.select().from(container).all();
  const hostName = opts.host ?? LOCAL_HOST;
  const target = typeof name === "string" ? all.find((c) => c.name === name && hostOf(c) === hostName) : undefined;
  if (!target || !target.updatable) {
    return { status: 422, body: { error: "not_updatable", message: "Este container não pode ser atualizado pelo dashboard." } };
  }
  if (db.select().from(hostTable).where(eq(hostTable.name, hostName)).get()?.reachable === false) {
    return { status: 422, body: { error: "host_unreachable", message: "O host não está respondendo." } };
  }
  return db.transaction((tx) => {
    const unit = unitOf(all, target.name, hostName);
    const busy = tx.select().from(updateRequest).where(and(inArray(updateRequest.container, unit), eq(updateRequest.host, hostName))).orderBy(desc(updateRequest.id)).all()
      .find((r) => r.status === "queued" || r.status === "running");
    if (busy) return { status: 409 as const, body: { error: "already_queued", message: "Já existe uma atualização em andamento para este serviço.", request: toPublic(busy) } };
    const base = { container: target.name, host: hostName, requestedBy, requestedAt: now, analysisId: opts.analysisId ?? null, targetVersion: opts.targetVersion ?? null, fromVersion: target.version, skipBackup: opts.skipBackup ?? false };
    const [row] = tx.insert(updateRequest).values({ ...base, status: "queued" }).returning().all();
    return { status: 202 as const, body: { id: row.id, container: row.container, status: row.status, requested_at: row.requestedAt.toISOString() } };
  });
}

export function getRequest(db: Db, id: number): PublicRequest | null {
  const r = db.select().from(updateRequest).where(eq(updateRequest.id, id)).get();
  return r ? toPublic(r) : null;
}

/** Queues the undo of `updated` request `id`; the host and the images come from that request's record, never from the caller (AD-009). */
export function requestRollback(db: Db, id: number, requestedBy: string, now = new Date()): RequestResult {
  return db.transaction((tx) => {
    const undone = tx.select().from(updateRequest).where(eq(updateRequest.id, id)).get();
    if (!undone) return { status: 404 as const, body: { error: "not_found", message: "Atualização não encontrada." } };
    const all = tx.select().from(container).all();
    const requests = tx.select().from(updateRequest).all();
    const verdict = rollbackVerdict(requests, (h, c) => unitOf(all, c, h), undone);
    if (verdict === "not_rollbackable") return { status: 422 as const, body: { error: "not_rollbackable", message: "Só a última atualização concluída pode ser desfeita." } };
    if (verdict === "busy") {
      const names = unitOf(all, undone.container, undone.host);
      const busy = requests.filter((r) => r.host === undone.host && names.includes(r.container) && (r.status === "queued" || r.status === "running")).sort((a, b) => b.id - a.id)[0];
      return { status: 409 as const, body: { error: "already_queued", message: "Já existe uma atualização em andamento para este serviço.", request: toPublic(busy) } };
    }
    if (verdict === "image_gone") return { status: 422 as const, body: { error: "image_gone", message: "A imagem anterior não está mais no host." } };
    if (tx.select().from(hostTable).where(eq(hostTable.name, undone.host)).get()?.reachable === false) {
      return { status: 422 as const, body: { error: "host_unreachable", message: "O host não está respondendo." } };
    }
    const installed = all.find((c) => c.name === undone.container && c.host === undone.host);
    const [row] = tx.insert(updateRequest).values({
      container: undone.container, host: undone.host, kind: "rollback", rollbackOf: undone.id, requestedBy, requestedAt: now, status: "queued",
      fromVersion: installed?.version ?? null, targetVersion: undone.fromVersion,
    }).returning().all();
    return { status: 202 as const, body: { id: row.id, container: row.container, status: row.status, requested_at: row.requestedAt.toISOString() } };
  });
}
