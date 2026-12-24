import { db } from "@/lib/db";
import { UNKNOWN_REASON_TEXT } from "@/lib/analysis";
import { LagChart, type LagItem, type LagStatus } from "@/components/lag-chart";
import { Group, PageHeader } from "@/components/ui";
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
    daysBehind: r.candidate.daysBehind,
  };
}

/** Which list a pending row goes to, and its colour on the chart. */
function statusOf(r: RowView): LagStatus {
  if (r.running || r.rollingBack) return "progress";
  if (r.offline) return "unknown";
  if (r.attention) return "failed";
  if (r.verdict === "analyzing") return "progress";
  return r.verdict === "safe" ? "ready" : r.verdict;
}
const NEEDS_YOU: LagStatus[] = ["failed", "breaking", "unknown"];

export default function DashboardPage() {
  const { board, summary, reanalyzing } = loadBoard(db());
  const failed = failedRows(board).filter((r) => !reanalyzing.has(r.key)).length;
  // the board is ordered by days behind (AD-007); each list keeps that order within a status
  const rows = board.pending.map((r) => {
    const v = view(r, true, reanalyzing.has(r.key));
    return { key: r.key, view: v, status: statusOf(v) };
  });
  const needsYou = rows.filter((r) => NEEDS_YOU.includes(r.status)).sort((a, b) => NEEDS_YOU.indexOf(a.status) - NEEDS_YOU.indexOf(b.status));
  const ready = rows.filter((r) => r.status === "ready");
  const busy = rows.filter((r) => r.status === "progress").sort((a, b) => Number(!a.view.running) - Number(!b.view.running));
  const list = (items: typeof rows) => items.map((r) => <ServiceRow key={r.key} row={r.view} />);
  const chart: LagItem[] = rows.map((r) => ({ key: r.key, title: r.view.title, days: r.view.daysBehind, status: r.status }));
  const n = summary.pending;
  const safe = safeTargets(board, reanalyzing);
  return (
    <main className="mx-auto flex max-w-[1232px] flex-col gap-6 px-4 py-6 md:gap-8 md:py-12">
      {n ? (
        <PageHeader title={`${n} ${n === 1 ? "atualização pendente" : "atualizações pendentes"}`} subtitle={<>O modelo <span className="max-md:hidden">lê as release notes e </span>marca o risco. Quem decide é você.</>}>
          <ReanalyzeFailed count={failed} />
        </PageHeader>
      ) : (
        <PageHeader title="Tudo em dia" subtitle="Nenhuma atualização pendente. O próximo aviso do Diun aparece aqui.">
          <ReanalyzeFailed count={failed} />
        </PageHeader>
      )}
      {chart.length > 0 && <LagChart items={chart} />}
      {needsYou.length > 0 && <Group testId="group-voce" title="Precisa de você" note={needsYou.length}>{list(needsYou)}</Group>}
      {ready.length > 0 && <Group testId="group-prontas" title="Prontas para atualizar" note={ready.length} action={safe.length ? <UpdateSafe containers={safe} /> : undefined}>{list(ready)}</Group>}
      {busy.length > 0 && <Group testId="group-andamento" title="Em andamento" note={busy.length}>{list(busy)}</Group>}
      {board.noticeOnly.length > 0 && (
        <Group testId="group-aviso" title="Só aviso" note={<><span className="max-md:hidden">banco de dados ou build local, </span>sem botão</>}>
          {board.noticeOnly.map((r) => <ServiceRow key={r.key} row={view(r, false, reanalyzing.has(r.key))} />)}
        </Group>
      )}
    </main>
  );
}
