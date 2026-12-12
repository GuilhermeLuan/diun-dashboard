import { basename } from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { container, updateRequest, type Db } from "@/lib/db";
import { LOCAL_HOST } from "@/lib/hosts";
import { rollbackVerdict } from "@/lib/rollback";
import { unitOf as knownUnit } from "@/lib/updates";
import { BAK, DEFAULT_SETTINGS, filesPresent, finish, healthy, step, recreateDependents, rollback, unitOf, type Host, type HostLookup, type Recovery, type Req, type Settings, hostFrom } from "./executor";
import { editComposeTags, resolveUnit } from "./unit";

/** What an update kept so it can be undone: the image id of each container and, for a fixed tag, the tag it ran. */
type Previous = { images: Record<string, string>; tag: string | null };

/**
 * Puts the previous images and tag of an `updated` request back and recreates the unit (AD-009). No backup, and the data is
 * not touched. The undo comes from the update's record and the unit as Docker describes it now; the compose backup copy is
 * not read, because a later attempt on the same unit overwrites it (Key decision 4).
 */
export async function processRollback(db: Db, host: Host, req: Req, s: Settings = DEFAULT_SETTINGS, refresh?: () => Promise<unknown>): Promise<void> {
  const done = async (fields: Partial<Req>) => {
    await refresh?.().catch(() => undefined);
    finish(db, req.id, fields);
  };
  const undone = req.rollbackOf ? db.select().from(updateRequest).where(eq(updateRequest.id, req.rollbackOf)).get() : undefined;
  const prev = undone?.previous ? (JSON.parse(undone.previous) as Previous) : null;
  if (!undone || !prev?.images) return await done({ outcome: "failed", detail: "A atualização desfeita não guardou a imagem anterior." });
  const edited: string[] = [];
  let recovery: Recovery | null = null;
  const save = () => db.update(updateRequest).set({ previous: JSON.stringify(recovery) }).where(eq(updateRequest.id, req.id)).run();
  let touched = false;
  try {
    const listed = await host.listContainers().catch(() => null);
    if (!listed) return await done({ outcome: "failed", detail: `${req.host} não respondeu` });
    const notes = new Map(db.select().from(container).where(eq(container.host, req.host)).all().map((c) => [c.name, c]));
    const infos = listed.map((c) => ({ ...c, notesRepo: notes.get(c.name)?.notesRepo ?? null }));
    const unit = resolveUnit(infos, req.container);
    if (!unit) return await done({ outcome: "failed", detail: "Container não encontrado ou sem compose." });

    const missing: string[] = [];
    for (const [name, id] of Object.entries(prev.images)) if (!(await host.imageId(id))) missing.push(name);
    if (missing.length) return await done({ outcome: "failed", detail: `A imagem anterior de ${missing.join(", ")} não está mais no host.` });

    const before = unit.members.map((m) => ({ name: m.name, ref: m.image, imageId: m.imageId }));
    const fixed = !!prev.tag;
    const refBack = (ref: string) => (fixed ? ref.replace(/:[^:/@]+$/, "") + ":" + prev.tag : ref);
    // the state before the rollback, so a restart in the middle can return to it
    recovery = {
      images: Object.fromEntries(before.map((b) => [b.name, b.imageId])), tag: fixed ? before[0].ref.split(":").pop()! : null,
      refs: Object.fromEntries(before.map((b) => [b.name, b.ref])), dir: unit.dir, files: unit.files, services: unit.services, dependents: unit.dependents, edited,
    };
    save();
    touched = true;
    if (fixed) {
      for (const f of await filesPresent(host, unit.files)) {
        const text = await host.readFile(f);
        const next = editComposeTags(text, unit.services, prev.tag!);
        if (next === text) continue;
        await host.copyFile(f, `${f}${BAK}`);
        edited.push(f);
        save();
        await host.writeFile(f, next);
      }
    }
    for (const b of before) if (prev.images[b.name]) await host.tag(prev.images[b.name], refBack(b.ref));
    await host.compose(unit.dir, unit.files, ["up", "-d", "--no-deps", "--pull", "never", "--force-recreate", ...unit.services]);
    await recreateDependents(host, unit.dir, unit.files, unit.dependents);
    step(db, req, "recriação", unit.services.join(", "));
    const backupText = undone.backup ? `backup ${basename(undone.backup)}` : "sem backup";
    const target = req.targetVersion ?? prev.tag ?? "a versão anterior";
    const up = await healthy(host, unit, s);
    step(db, req, "health check", up ? "passou" : "falhou", up);
    if (up) return await done({ outcome: "reverted", detail: `Voltou para ${target}. Dados não restaurados; ${backupText}` });
    // not healthy: the unit stays as it is; moving it forward again over its data is worse than stopping for a human (Key decision 6)
    return await done({ outcome: "rollback_unhealthy", detail: `Voltou para ${target}, mas não passou no health check. Dados não restaurados; ${backupText}` });
  } catch (e) {
    const msg = (e as Error).message;
    if (!touched || !recovery) return await done({ outcome: "failed", detail: msg });
    try {
      await rollback(host, recovery);
      return await done({ outcome: "failed", detail: `Erro no meio do rollback (${msg}); o serviço voltou ao estado anterior.` });
    } catch (e2) {
      return await done({ outcome: "rollback_unhealthy", detail: `Erro no meio do rollback (${msg}) e a restauração falhou: ${(e2 as Error).message}` });
    }
  }
}

/**
 * Records on each container's latest `updated` request whether its previous images are still on the host (Key decision 5).
 * A host that does not answer keeps what it had.
 */
export async function markRollbackReady(db: Db, hosts: HostLookup, names: string[] = [LOCAL_HOST]): Promise<void> {
  const requests = db.select().from(updateRequest).orderBy(desc(updateRequest.id)).all();
  const containers = db.select().from(container).all();
  for (const r of requests) {
    if (!names.includes(r.host)) continue;
    // only the latest `updated` of a container can be undone, so only those are worth a look at Docker
    const v = rollbackVerdict(requests.map((x) => ({ ...x, rollbackReady: true })), (h, c) => knownUnit(containers, c, h), r);
    if (v === "not_rollbackable") continue;
    const prev = r.previous ? (JSON.parse(r.previous) as Previous) : null;
    if (!prev?.images) continue;
    const host = hostFrom(hosts, r.host);
    try {
      let ready = true;
      for (const id of Object.values(prev.images)) if (!(await host.imageId(id))) ready = false;
      db.update(updateRequest).set({ rollbackReady: ready }).where(and(eq(updateRequest.id, r.id))).run();
    } catch {
      // the host did not answer: keep what it had
    }
  }
}
