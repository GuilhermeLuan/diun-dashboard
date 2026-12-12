import { db } from "@/lib/db";
import { UNKNOWN_REASON_TEXT } from "@/lib/analysis";
import { PageTitle } from "@/components/page-title";
import { ServiceRow, type RowView } from "@/components/service-row";
import { isBusy, needsAttention, safeTargets, type UnitRow } from "@/lib/candidates";
import { LOCAL_HOST } from "@/lib/hosts";
import { panelOf } from "@/lib/panel";
import { spClock } from "@/lib/time";
import { UpdateSafe } from "@/components/update-safe";
import { ReanalyzeFailed } from "@/components/reanalyze-failed";
import { failedRows, loadBoard } from "@/server/board";

const NOT_UPDATABLE: Record<string, string> = {
  database: "Imagem de banco: atualize pelo procedimento de dump/restore.",
  "local-build": "Build local: atualize pelo repositório do app.",
  self: "Container do próprio dashboard.",
  no_compose: "Container sem compose.",
};

function view(r: UnitRow, actionable: boolean, reanalyzing: boolean): RowView {
  const a = r.analysis;
  const commitOnly = a?.reason === "no_range" && r.primary.versionSource === "commit";
  const reasonText = a?.verdict === "unknown" && a.reason ? `${UNKNOWN_REASON_TEXT[a.reason]}${commitOnly ? " (só o commit)" : ""}` : null;
  const notUpdatable = r.containers.length ? NOT_UPDATABLE[r.primary.notUpdatableReason ?? ""] : null;
  return {
    container: r.primary.name,
    host: r.host,
    hostTag: r.host === LOCAL_HOST ? null : r.host,
    title: r.title,
    subtitle: r.subtitle,
    // a commit version reads "e524bca (2026-11-07)"; the row shows the hash
    from: r.rollingBack ? r.rollingBack.from : r.candidate.from.split(" (")[0],
    to: r.rollingBack ? r.rollingBack.to : r.candidate.to,
    verdict: a && !reanalyzing ? (a.verdict as RowView["verdict"]) : "analyzing",
    reanalyzing,
    excerpt: a?.excerpt ?? null,
    reasonText,
    summary: reanalyzing ? "Analisando as release notes…" : actionable ? (a?.summary ?? (reasonText ? `${reasonText}. Leia as notas antes de atualizar.` : "Analisando as release notes…")) : (notUpdatable ?? a?.summary ?? ""),
    releases: a?.releases ? (JSON.parse(a.releases) as string[]) : [],
    notesUrl: r.primary.notesRepo ? `https://github.com/${r.primary.notesRepo}/releases` : null,
    running: isBusy(r.lastRequest) ? r.lastRequest!.id : null,
    attention: needsAttention(r.lastRequest) ? { outcome: r.lastRequest!.outcome!, detail: r.lastRequest!.detail } : null,
    actionable,
    security: a?.security === true,
    offline: r.offline ? spClock(r.offline) : null,
    rollingBack: !!r.rollingBack,
    panel: panelOf(r),
  };
}

function Card({ title, subtitle, action, children }: { title: string; subtitle: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-4 md:px-6">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-[13px] text-muted">{subtitle}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function DashboardPage() {
  const { board, summary, reanalyzing } = loadBoard(db());
  const failed = failedRows(board).filter((r) => !reanalyzing.has(r.key)).length;
  const stats: [string, string, string, string][] = [
    ["Pendentes", String(summary.pending), "text-ink", `${summary.updatable_now} atualizáveis agora`],
    ["Breaking change", String(summary.breaking), "text-breaking", summary.breakingNames.join(", ") || "nenhum"],
    ["Mais atrasado", `${summary.oldest_days} dias`, "text-ink", summary.oldest_container ?? "nenhum"],
    ["Precisa de atenção", String(summary.attention), "text-danger", summary.attentionNote ?? "nada"],
  ];
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pt-8 md:px-0">
      <PageTitle tab="pendentes" pending={summary.pending} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map(([label, value, color, note]) => (
          <div key={label} data-testid={`stat-${label}`} className="flex flex-col gap-1.5 rounded-[10px] border border-line bg-surface p-4">
            <span className="text-xs font-medium text-muted">{label}</span>
            <span className={`text-2xl font-semibold ${color}`}>{value}</span>
            <span className="text-xs text-muted">{note}</span>
          </div>
        ))}
      </div>
      {board.pending.length ? (
        <Card title="Pendentes" subtitle="ordenado por dias de atraso" action={<div className="ml-auto flex items-center gap-2"><ReanalyzeFailed count={failed} /><UpdateSafe containers={safeTargets(board, reanalyzing)} /></div>}>
          {board.pending.map((r) => <ServiceRow key={r.key} row={view(r, true, reanalyzing.has(r.key))} />)}
        </Card>
      ) : (
        <section className="rounded-[14px] border border-line bg-surface px-6 py-10 text-center">
          <p className="text-base font-semibold">Tudo em dia</p>
        </section>
      )}
      {board.noticeOnly.length > 0 && (
        <Card title="Só aviso" subtitle="banco de dados ou build local — sem botão">
          {board.noticeOnly.map((r) => <ServiceRow key={r.key} row={view(r, false, reanalyzing.has(r.key))} />)}
        </Card>
      )}
    </main>
  );
}
