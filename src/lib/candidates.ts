import { compareVersions, parseVersion, splitImage, variantOf } from "./versions";
import { spDay } from "./time";

export type ContainerRow = {
  name: string; image: string; repo: string; tag: string; tagKind: string; version: string | null; versionSource?: string | null;
  digest: string | null; notesRepo: string | null; project: string | null; composeService: string | null;
  updatable: boolean; notUpdatableReason: string | null; refreshedAt: Date;
};
export type EventRow = { id: number; receivedAt: Date; status: string; image: string; digest: string; supersededBy: number | null };
export type AnalysisRow = { id: number; notesRepo: string | null; fromVersion: string | null; toVersion: string; verdict: string; reason: string | null; excerpt: string | null; summary: string | null; releases: string | null };
export type RequestRow = { id: number; container: string; status: string; outcome: string | null; detail: string | null; backup: string | null; requestedAt: Date; finishedAt: Date | null };

export type Candidate = { from: string; to: string; toVersion: string; daysBehind: number; since: Date };

export type UnitRow = {
  key: string;
  title: string;
  containers: string[];
  subtitle: string;
  primary: ContainerRow;
  candidate: Candidate;
  analysis: AnalysisRow | null;
  lastRequest: RequestRow | null;
  updatable: boolean;
};

const DAY = 86_400_000;

/** The candidate a container would move to, or null when nothing newer is pending. */
export function candidateFor(c: ContainerRow, events: EventRow[], now: Date): Candidate | null {
  const mine = events.filter((e) => splitImage(e.image).repo === c.repo);
  if (c.tagKind === "fixed") {
    const newer = mine.filter((e) => {
      const tag = splitImage(e.image).tag;
      return e.status === "new" && e.supersededBy == null && parseVersion(tag) && c.version && variantOf(tag) === variantOf(c.tag) && compareVersions(tag, c.version) > 0;
    });
    if (!newer.length) return null;
    const best = newer.reduce((a, b) => (compareVersions(splitImage(b.image).tag, splitImage(a.image).tag) > 0 ? b : a));
    const since = new Date(Math.min(...newer.map((e) => e.receivedAt.getTime())));
    const to = splitImage(best.image).tag;
    return { from: c.version ?? c.tag, to, toVersion: to, since, daysBehind: Math.floor((now.getTime() - since.getTime()) / DAY) };
  }
  if (c.tagKind !== "floating") return null;
  const sameTag = mine.filter((e) => splitImage(e.image).tag === c.tag).sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  if (!sameTag.length) return null;
  const latest = sameTag[sameTag.length - 1];
  if (latest.digest === c.digest) return null;
  const lastInstalled = sameTag.map((e) => e.digest).lastIndexOf(c.digest ?? "\0");
  const pending = sameTag.slice(lastInstalled + 1);
  const since = pending[0].receivedAt;
  return {
    from: c.version ?? (c.digest ? c.digest.replace("sha256:", "").slice(0, 7) : c.tag),
    to: c.tag,
    toVersion: `digest:${latest.digest.replace("sha256:", "").slice(0, 12)}`,
    since,
    daysBehind: Math.floor((now.getTime() - since.getTime()) / DAY),
  };
}

export function unitKey(c: ContainerRow): string {
  return c.notesRepo && c.project ? `${c.project}/${c.notesRepo}` : c.name;
}

export function titleFor(c: ContainerRow): string {
  const base = c.notesRepo ? c.notesRepo.split("/")[1] : (c.composeService ?? c.name);
  if (/[A-Z]/.test(base)) return base;
  return base.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export type Board = { pending: UnitRow[]; noticeOnly: UnitRow[] };

export function buildBoard(containers: ContainerRow[], events: EventRow[], analyses: AnalysisRow[], requests: RequestRow[], now: Date): Board {
  const groups = new Map<string, ContainerRow[]>();
  for (const c of containers) groups.set(unitKey(c), [...(groups.get(unitKey(c)) ?? []), c]);
  const rows: UnitRow[] = [];
  for (const [key, members] of groups) {
    const withCand = members.map((c) => ({ c, cand: candidateFor(c, events, now) })).filter((x) => x.cand) as { c: ContainerRow; cand: Candidate }[];
    if (!withCand.length) continue;
    withCand.sort((a, b) => b.cand.daysBehind - a.cand.daysBehind || a.c.name.localeCompare(b.c.name));
    const { c: primary, cand } = withCand[0];
    const names = members.map((m) => m.name).sort();
    const analysis = analyses.find((a) => a.notesRepo === primary.notesRepo && a.fromVersion === primary.version && a.toVersion === cand.toVersion) ?? null;
    // AD-006: a floating row names the newest release its analysis read, in the installed version's style
    const newest = primary.tagKind === "floating" && analysis?.releases ? (JSON.parse(analysis.releases) as string[])[0] : undefined;
    if (newest) cand.to = /^v/.test(cand.from) ? newest : newest.replace(/^v/, "");
    const lastRequest = requests.filter((r) => names.includes(r.container)).sort((a, b) => b.id - a.id)[0] ?? null;
    rows.push({
      key,
      title: titleFor(primary),
      containers: names,
      subtitle: names.length === 1 && primary.project && primary.project.toLowerCase() !== names[0].toLowerCase() ? `${names[0]} · ${primary.project}` : names.join(", "),
      primary,
      candidate: cand,
      analysis,
      lastRequest,
      updatable: members.every((m) => m.updatable),
    });
  }
  const order = (a: UnitRow, b: UnitRow) => b.candidate.daysBehind - a.candidate.daysBehind || a.primary.name.localeCompare(b.primary.name);
  // a unit whose last update is done and installed has no candidate, so it already left the list
  return { pending: rows.filter((r) => r.updatable).sort(order), noticeOnly: rows.filter((r) => !r.updatable).sort(order) };
}

const ATTENTION = new Set(["rolled_back", "rollback_unhealthy", "backup_failed", "failed"]);
export const isBusy = (r: RequestRow | null) => !!r && (r.status === "queued" || r.status === "running");
export const needsAttention = (r: RequestRow | null) => !!r && r.status === "done" && ATTENTION.has(r.outcome ?? "");

/** Rows "Atualizar seguras" queues: a `safe` verdict, nothing queued or running, and no failed last try. */
export const safeBatch = (board: Board): string[] =>
  board.pending.filter((r) => r.analysis?.verdict === "safe" && !isBusy(r.lastRequest) && !needsAttention(r.lastRequest)).map((r) => r.primary.name);

export type Summary = { pending: number; updatable_now: number; breaking: number; oldest_days: number; oldest_container: string | null; attention: number };

export function summarize(board: Board): Summary & { breakingNames: string[]; attentionNote: string | null } {
  const p = board.pending;
  const oldest = p[0] ?? null;
  const breaking = p.filter((r) => r.analysis?.verdict === "breaking");
  const attention = p.filter((r) => needsAttention(r.lastRequest));
  return {
    pending: p.length,
    updatable_now: p.filter((r) => !isBusy(r.lastRequest)).length,
    breaking: breaking.length,
    oldest_days: oldest?.candidate.daysBehind ?? 0,
    oldest_container: oldest ? oldest.primary.name : null,
    attention: attention.length,
    breakingNames: breaking.map((r) => r.title),
    attentionNote: attention[0] ? `${attention[0].title} voltou à versão anterior` : null,
  };
}

export function headerLine(containers: ContainerRow[], requests: RequestRow[], now: Date): string {
  const newest = Math.max(0, ...containers.map((c) => c.refreshedAt.getTime()));
  const minutes = newest ? Math.max(0, Math.floor((now.getTime() - newest) / 60_000)) : 0;
  return `Inventário atualizado há ${minutes} min · ${updatesToday(requests, now)} atualizações hoje`;
}

/** Requests of the São Paulo day; `refused` rows date from the removed daily limit and do not count. */
export function updatesToday(requests: { outcome: string | null; requestedAt: Date }[], now: Date): number {
  const today = spDay(now);
  return requests.filter((r) => r.outcome !== "refused" && spDay(r.requestedAt) === today).length;
}
