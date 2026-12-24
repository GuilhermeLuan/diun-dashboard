import { container, db, releaseAnalysis, updateRequest } from "@/lib/db";
import { hostOf } from "@/lib/candidates";
import { LOCAL_HOST } from "@/lib/hosts";
import { rollbackOffers } from "@/lib/rollback";
import { unitOf } from "@/lib/updates";
import { RollbackAction } from "@/components/rollback-action";
import { HISTORY_LABELS } from "@/lib/analysis";
import { dayLabel, spClock } from "@/lib/time";
import { titleFor } from "@/lib/candidates";
import { Group, PageHeader, State, Version, type Tone } from "@/components/ui";
import { loadHistory } from "@/server/board";

const TONE: Record<string, Tone> = { updated: "ready", reverted: "ready", rolled_back: "reverted", rollback_unhealthy: "failed", backup_failed: "failed", failed: "failed", no_update: "neutral", refused: "neutral" };

export default function HistoryPage() {
  const now = new Date();
  const rows = loadHistory(db());
  const containers = db().select().from(container).all();
  const byName = new Map(containers.map((c) => [`${hostOf(c)}/${c.name}`, c]));
  const offers = rollbackOffers(db().select().from(updateRequest).all(), (h, c) => unitOf(containers, c, h));
  const releasesOf = new Map(db().select().from(releaseAnalysis).all().map((a) => [a.id, a.releases ? (JSON.parse(a.releases) as string[]) : []]));
  // a floating update names the release its analysis read (AD-006), else the tag
  const toVersion = (r: (typeof rows)[number], tag: string | undefined) => {
    const newest = r.analysisId ? releasesOf.get(r.analysisId)?.[0] : undefined;
    if (r.targetVersion) return r.targetVersion;
    if (newest) return /^v/.test(r.fromVersion ?? "") ? newest : newest.replace(/^v/, "");
    return tag ?? "latest";
  };
  // newest first, so a day's rows are together
  const days = new Map<string, typeof rows>();
  for (const r of rows) {
    const label = dayLabel(r.requestedAt, now);
    days.set(label, [...(days.get(label) ?? []), r]);
  }
  return (
    <main className="mx-auto flex max-w-[1232px] flex-col gap-6 px-4 py-6 md:gap-8 md:py-12">
      <PageHeader title="Histórico" subtitle="O que foi pedido por aqui e como terminou." />
      {!rows.length && <p className="rounded-xl bg-surface px-5 py-6 text-sm text-muted">Nada pedido ainda.</p>}
      {[...days].map(([label, items]) => (
        <Group key={label} title={label}>
          {items.map((r) => {
            const c = byName.get(`${hostOf(r)}/${r.container}`);
            const outcome = r.outcome ?? "failed";
            const offer = offers.get(r.id);
            const base = r.detail ?? (r.backup ? `Backup ${r.backup.split("/").pop()}` : "");
            const detail = offer && offer !== "on" ? [r.detail, "Sem rollback: a imagem antiga foi removida do host."].filter(Boolean).join(" ") : base;
            return (
              <div key={r.id} data-testid="history-row" className="history-row border-b border-line last:border-b-0">
                <span className="justify-self-end font-mono text-[13px] tracking-[-0.01em] text-muted [grid-area:time] lg:justify-self-start">{spClock(r.requestedAt)}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-2 [grid-area:name]">
                  <span className="text-[15px] leading-5 font-semibold">{c ? titleFor(c) : r.container}</span>
                  {hostOf(r) !== LOCAL_HOST && <span data-testid="host-tag" className="rounded bg-selected px-1.5 text-xs font-medium whitespace-nowrap">{hostOf(r)}</span>}
                </span>
                <Version from={r.fromVersion ?? "?"} to={toVersion(r, c?.tag)} className="min-w-0 [grid-area:ver]" />
                <span className="flex [grid-area:state]"><State tone={TONE[outcome] ?? "neutral"}>{HISTORY_LABELS[outcome] ?? outcome}</State></span>
                {/* docker errors carry 64-char ids with no spaces: break anywhere, show 4 lines (a rollback detail names its backup file), the rest on hover */}
                <span title={detail || undefined} className="line-clamp-4 text-[13px] leading-[18px] text-muted [grid-area:detail] [overflow-wrap:anywhere]">{detail}</span>
                <span data-testid="history-action" className="flex [grid-area:action] empty:hidden lg:justify-end lg:empty:block">
                  {offer && <RollbackAction enabled={offer === "on"} view={{ id: r.id, title: c ? titleFor(c) : r.container, from: toVersion(r, c?.tag), to: r.fromVersion ?? "?", backup: r.backup }} />}
                </span>
              </div>
            );
          })}
        </Group>
      ))}
    </main>
  );
}
