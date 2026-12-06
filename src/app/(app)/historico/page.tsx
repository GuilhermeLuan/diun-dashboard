import { container, db, releaseAnalysis, updateRequest } from "@/lib/db";
import { hostOf } from "@/lib/candidates";
import { LOCAL_HOST } from "@/lib/hosts";
import { rollbackOffers } from "@/lib/rollback";
import { unitOf } from "@/lib/updates";
import { RollbackAction } from "@/components/rollback-action";
import { HISTORY_LABELS } from "@/lib/analysis";
import { formatWhen } from "@/lib/time";
import { titleFor } from "@/lib/candidates";
import { Arrow, Badge, type Tone } from "@/components/ui";
import { PageTitle } from "@/components/page-title";
import { loadBoard, loadHistory } from "@/server/board";

const TONE: Record<string, Tone> = { updated: "safe", reverted: "info", rolled_back: "danger", rollback_unhealthy: "danger", backup_failed: "danger", failed: "danger", no_update: "unknown", refused: "unknown" };

// requested_by holds the account e-mail; the table shows its local part as a name
const displayName = (email: string) => email.split("@")[0].replace(/^./, (c) => c.toUpperCase());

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
  const { summary } = loadBoard(db(), now);
  const cols = "grid grid-cols-[100px_130px_170px_130px_120px_minmax(180px,1fr)_170px] items-center gap-4 px-6";
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pt-8 md:px-0">
      <PageTitle tab="historico" pending={summary.pending} />
      <section className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <div className="min-w-[1120px]">
          <div className={`${cols} border-b border-line bg-surface-muted py-2.5 text-xs font-medium text-muted`}>
            <span>Quando</span><span>Serviço</span><span>Versão</span><span>Resultado</span><span>Pedido por</span><span>Detalhe</span><span>Ação</span>
          </div>
          {rows.map((r) => {
            const c = byName.get(`${hostOf(r)}/${r.container}`);
            const outcome = r.outcome ?? "failed";
            return (
              <div key={r.id} data-testid="history-row" className={`${cols} border-b border-line py-3.5 text-[13px] last:border-b-0`}>
                <span>{formatWhen(r.requestedAt, now)}</span>
                <span className="flex flex-col items-start gap-1">
                  <span className="font-semibold">{c ? titleFor(c) : r.container}</span>
                  {hostOf(r) !== LOCAL_HOST && <span data-testid="host-tag" className="whitespace-nowrap rounded bg-info-bg px-1.5 py-px text-[11px] font-medium text-info">{hostOf(r)}</span>}
                </span>
                <span className="flex items-center gap-1.5 font-mono">{r.fromVersion ?? "?"}<Arrow />{toVersion(r, c?.tag)}</span>
                <span><Badge tone={TONE[outcome] ?? "unknown"}>{HISTORY_LABELS[outcome] ?? outcome}</Badge></span>
                <span className="text-muted">{displayName(r.requestedBy)}</span>
                {/* docker errors carry 64-char ids with no spaces: break anywhere, show 4 lines (a rollback detail names its backup file), the rest on hover */}
                <span title={r.detail ?? undefined} className="line-clamp-4 text-muted [overflow-wrap:anywhere]">{r.detail ?? (r.backup ? `Backup ${r.backup.split("/").pop()}` : "")}</span>
                <span data-testid="history-action">
                  {offers.has(r.id) ? (
                    <RollbackAction enabled={offers.get(r.id) === "on"} view={{ id: r.id, title: c ? titleFor(c) : r.container, from: toVersion(r, c?.tag), to: r.fromVersion ?? "?", backup: r.backup }} />
                  ) : <span className="text-muted">—</span>}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
