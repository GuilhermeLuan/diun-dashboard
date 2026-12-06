import { hostOf, type RequestRow } from "./candidates";

export type RollbackRequest = RequestRow & { rollbackOf?: number | null; rollbackReady?: boolean | null };
export type Offer = "on" | "off" | "none";
export type Verdict = "ok" | "not_rollbackable" | "busy" | "image_gone";
type UnitOf = (host: string, container: string) => string[];

/**
 * Whether request `r` can be undone (Key decision 3): it is an `updated` update, the latest of its container,
 * not undone yet, with nothing queued or running for its unit, and its previous images still on the host.
 */
export function rollbackVerdict(requests: RollbackRequest[], unitOf: UnitOf, r: RollbackRequest): Verdict {
  if (!(r.status === "done" && r.outcome === "updated" && (r.kind ?? "update") === "update")) return "not_rollbackable";
  // a unit's request carries the name of whichever member was its primary, so "the latest" is the latest of the unit
  const names = unitOf(hostOf(r), r.container);
  const updated = requests.filter((x) => x.status === "done" && x.outcome === "updated" && (x.kind ?? "update") === "update" && hostOf(x) === hostOf(r) && (x.container === r.container || names.includes(x.container)));
  const latest = updated.reduce((a, b) => (b.id > a.id ? b : a));
  const undone = requests.some((x) => x.kind === "rollback" && x.rollbackOf === r.id && x.outcome === "reverted");
  if (latest.id !== r.id || undone) return "not_rollbackable";
  if (requests.some((x) => (x.status === "queued" || x.status === "running") && hostOf(x) === hostOf(r) && names.includes(x.container))) return "busy";
  return r.rollbackReady === true ? "ok" : "image_gone";
}

/** What "Histórico" shows in "Ação" for each request; a request with no entry shows "—". */
export function rollbackOffers(requests: RollbackRequest[], unitOf: UnitOf): Map<number, Offer> {
  const offers = new Map<number, Offer>();
  for (const r of requests) {
    const v = rollbackVerdict(requests, unitOf, r);
    if (v === "ok") offers.set(r.id, "on");
    else if (v === "image_gone") offers.set(r.id, "off");
  }
  return offers;
}
