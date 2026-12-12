"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PanelView } from "@/lib/panel";
import { Arrow, Badge, Button, type Tone, type Variant } from "./ui";

export type RowView = {
  container: string;
  /** the host the container runs on, and the tag shown for it (null on init01) */
  host: string;
  hostTag: string | null;
  title: string;
  subtitle: string;
  from: string;
  to: string;
  verdict: "safe" | "breaking" | "unknown" | "analyzing";
  excerpt: string | null;
  reasonText: string | null;
  summary: string;
  releases: string[];
  notesUrl: string | null;
  running: number | null;
  attention: { outcome: string; detail: string | null } | null;
  actionable: boolean;
  /** the analysis found a security fix in the notes */
  security: boolean;
  /** `HH:mm` its host stopped answering, or null */
  offline: string | null;
  rollingBack: boolean;
  /** its analysis was asked again and the runner has not finished */
  reanalyzing: boolean;
  panel: PanelView;
};

const VERDICT: Record<RowView["verdict"], [Tone, string]> = {
  safe: ["safe", "Seguro"],
  breaking: ["breaking", "Breaking change"],
  unknown: ["unknown", "Inconclusivo"],
  analyzing: ["info", "Analisando…"],
};
const ATTENTION: Record<string, string> = { rolled_back: "Rollback feito", rollback_unhealthy: "Precisa de atenção", backup_failed: "Backup falhou", failed: "Falhou" };

export function ServiceRow({ row }: { row: RowView }) {
  const router = useRouter();
  const [running, setRunning] = useState<number | null>(row.running);
  const [dialog, setDialog] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);
  const post = (path: string) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: row.container, host: row.host }) });

  useEffect(() => setRunning(row.running), [row.running]);

  // the runner answers a re-analysis on its own turn: ask the page again until the request is gone
  useEffect(() => {
    if (!row.reanalyzing) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [row.reanalyzing, router]);

  async function reanalyze() {
    setError(null);
    const res = await post("/api/analyses/rerun");
    if (!res.ok) setError((await res.json().catch(() => ({}))).message ?? "Não deu para pedir a análise.");
    router.refresh();
  }

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/updates/${running}`);
      if (!res.ok) return;
      if ((await res.json()).status === "done") {
        clearInterval(t);
        setRunning(null);
        router.refresh();
      }
    }, 3000);
    return () => clearInterval(t);
  }, [running, router]);

  async function queue() {
    setDialog(false);
    setError(null);
    const res = await post("/api/updates");
    const body = await res.json();
    if (res.status === 202) setRunning(body.id);
    else if (res.status === 409) setRunning(body.request.id);
    else setError(body.message);
    router.refresh();
  }

  useEffect(() => {
    if (!checking) return;
    const t = setInterval(async () => {
      const res = await fetch("/api/inventory");
      if (res.ok && !(await res.json()).pending) {
        clearInterval(t);
        setChecking(false);
        router.refresh();
      }
    }, 3000);
    return () => clearInterval(t);
  }, [checking, router]);

  async function recheck() {
    setError(null);
    const res = await fetch("/api/inventory", { method: "POST" });
    if (res.ok) setChecking(true);
    else setError("Não deu para pedir a verificação.");
  }

  async function dismiss() {
    if (!confirm(`Ignorar ${row.title} ${row.to}? A linha volta quando sair uma versão mais nova.`)) return;
    setError(null);
    const res = await post("/api/updates/dismiss");
    if (!res.ok) setError((await res.json().catch(() => ({}))).message ?? "Não deu para ignorar.");
    router.refresh();
  }

  const needsConfirm = row.verdict !== "safe";
  const onAction = () => (needsConfirm ? setDialog(true) : queue());

  let badge: [Tone, string] = VERDICT[row.verdict];
  let summary = row.summary;
  let button: [Variant, string] = row.verdict === "breaking" ? ["warning", "Revisar e atualizar"] : row.verdict === "safe" ? ["primary", "Atualizar"] : ["secondary", "Atualizar"];
  if (row.attention) {
    badge = ["danger", ATTENTION[row.attention.outcome] ?? "Precisa de atenção"];
    summary = row.attention.detail ?? summary;
    button = ["secondary", "Tentar de novo"];
  }
  if (running) {
    badge = ["info", "Atualizando"];
    summary = "Atualizando: backup, recriação e health check em andamento…";
    button = ["ghost", "Atualizando…"];
  }
  if (row.rollingBack) {
    badge = ["info", "Revertendo"];
    summary = "Revertendo: recriando o serviço e esperando o health check…";
  }
  if (row.offline) {
    badge = ["unknown", "Offline"];
    button = ["secondary", "Atualizar"];
    summary = `${row.host} não respondeu desde ${row.offline}. Mostrando o último estado conhecido.`;
  }
  const blocked = !!running || !!row.offline || row.rollingBack;
  const toggle = (e: React.MouseEvent) => {
    // the buttons act on their own; only the chevron, a button too, opens the panel like the rest of the row
    const hit = (e.target as HTMLElement).closest("button, a");
    if (hit && !hit.hasAttribute("data-chevron")) return;
    setOpen((o) => !o);
  };
  const panelId = `panel-${row.container}-${row.host}`;

  return (
    <div className="border-b border-line last:border-b-0">
    <div data-testid="service-row" data-container={row.container} data-host={row.host} onClick={toggle} className="flex cursor-pointer flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:gap-6 md:px-6 md:py-3">
      <div className="flex items-center gap-2.5 md:w-[310px] md:shrink-0">
        <button type="button" data-chevron data-testid="row-chevron" aria-expanded={open} aria-controls={panelId} aria-label={`Notas de ${row.title}`} className="text-muted">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d={open ? "m6 9 6 6 6-6" : "m9 6 6 6-6 6"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-semibold">{row.title}</span>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
            {row.subtitle}
            {row.hostTag && <span data-testid="host-tag" className="whitespace-nowrap rounded bg-info-bg px-1.5 py-px text-[11px] font-medium text-info">{row.hostTag}</span>}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2 font-mono text-[13px] md:w-[230px] md:shrink-0">
        <span className="text-muted">{row.rollingBack ? row.from : row.from}</span>
        <Arrow />
        <span className="font-medium">{row.to}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={badge[0]}>{badge[1]}</Badge>
          {row.security && !row.offline && <Badge tone="security">Segurança</Badge>}
        </div>
        <p title={summary} className="line-clamp-3 text-[13px] text-muted [overflow-wrap:anywhere]">{summary}</p>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1 self-start md:w-[190px] md:shrink-0 md:flex-col md:items-stretch md:self-auto">
        {row.actionable && !row.rollingBack && (
          <Button variant={button[0]} disabled={blocked} onClick={onAction}>
            {button[1]}
          </Button>
        )}
        {row.offline && <span className="text-[11px] text-muted">Indisponível: host offline</span>}
        <div className="flex md:justify-center">
          <Button variant="ghost" className="px-2 py-1 text-xs" disabled={row.reanalyzing} onClick={reanalyze} title="Ler as release notes de novo com o modelo">
            {row.reanalyzing ? "Analisando…" : "Analisar de novo"}
          </Button>
        </div>
        <div className="flex gap-1 md:justify-center">
          <Button variant="ghost" className={`px-2 py-1 text-xs ${row.offline ? "opacity-50" : ""}`} disabled={blocked || checking} onClick={recheck} title="Atualizei fora do dashboard: reler os containers agora">
            {checking ? "Verificando…" : "Já atualizei"}
          </Button>
          <Button variant="ghost" className={`px-2 py-1 text-xs ${row.offline ? "opacity-50" : ""}`} disabled={blocked} onClick={dismiss} title="Esconder esta versão até sair uma mais nova">
            Ignorar versão
          </Button>
        </div>
      </div>
      {dialog && <div onClick={(e) => e.stopPropagation()}><ConfirmDialog row={row} onCancel={() => setDialog(false)} onConfirm={queue} /></div>}
    </div>
    {open && <NotesPanel id={panelId} row={row} />}
    </div>
  );
}

function Cite({ tone, title, text }: { tone: "security" | "breaking"; title: string; text: string }) {
  const c = tone === "security" ? ["bg-security-bg", "bg-security", "text-security"] : ["bg-breaking-bg", "bg-breaking", "text-breaking"];
  return (
    <div data-testid={`cite-${tone}`} className={`flex overflow-hidden rounded-md ${c[0]}`}>
      <span className={`w-[3px] shrink-0 ${c[1]}`} />
      <div className="flex flex-col gap-1.5 px-3.5 py-3">
        <span className={`text-xs font-medium ${c[2]}`}>{title}</span>
        <p className="font-mono text-xs leading-[18px] [overflow-wrap:anywhere]">“{text}”</p>
      </div>
    </div>
  );
}

/** What the analysis already holds, in place; it asks nothing new. */
function NotesPanel({ id, row }: { id: string; row: RowView }) {
  const p = row.panel;
  return (
    <div id={id} data-testid="notes-panel" onClick={(e) => e.stopPropagation()} className="mx-4 mb-4 flex flex-col gap-4 rounded-[10px] border border-line bg-bg p-4 md:ml-[74px] md:mr-6 md:flex-row md:gap-8">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="text-xs font-medium text-muted">Resumo da análise</span>
        <p className={`text-[13px] leading-5 ${p.muted ? "text-muted" : ""}`}>{p.text}</p>
        {p.securityExcerpt && <Cite tone="security" title={`Correção de segurança · ${row.to} · release notes`} text={p.securityExcerpt} />}
        {p.breakingExcerpt && <Cite tone="breaking" title={`Trecho de ${row.to} · release notes`} text={p.breakingExcerpt} />}
      </div>
      <div className="flex flex-col gap-2.5 md:w-[300px] md:shrink-0">
        <span className="text-xs font-medium text-muted">Releases lidas</span>
        {p.releases.length ? (
          <div className="flex flex-wrap gap-1.5">
            {p.releases.map((r) => <span key={r} className="rounded-full border border-line bg-surface px-2 py-[3px] font-mono text-xs">{r}</span>)}
          </div>
        ) : <span className="text-[13px] text-muted">nenhuma</span>}
        {p.notesUrl && (
          <>
            <span className="text-xs font-medium text-muted">Notas completas</span>
            <a href={p.notesUrl} target="_blank" rel="noreferrer" className="text-[13px] font-medium text-primary [overflow-wrap:anywhere]">{p.notesUrl.replace("https://", "")} ↗</a>
          </>
        )}
      </div>
    </div>
  );
}

function ConfirmDialog({ row, onCancel, onConfirm }: { row: RowView; onCancel: () => void; onConfirm: () => void }) {
  const [ack, setAck] = useState(false);
  const [tone, label] = VERDICT[row.verdict];
  const breaking = row.verdict === "breaking";
  const meta: [string, React.ReactNode][] = [
    ["Releases lidas", row.releases.length ? row.releases.slice().reverse().join(" · ") : "nenhuma"],
    ["Antes de atualizar", "backup de volumes (máx. 2 GB)"],
    ["Se falhar", `volta para ${row.from} e restaura o compose`],
  ];
  if (row.notesUrl) meta.push(["Notas completas", <a key="l" href={row.notesUrl} target="_blank" rel="noreferrer" className="text-primary">{row.notesUrl.replace("https://", "")} ↗</a>]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0d0f]/45 md:items-start md:p-4 md:pt-[200px]">
      <div role="dialog" aria-modal="true" aria-labelledby={`t-${row.container}`} className="flex h-full w-full flex-col gap-5 overflow-y-auto bg-surface p-7 shadow-[0_16px_48px_rgba(0,0,0,0.18)] md:h-auto md:max-w-[560px] md:rounded-[14px]">
        <div className="flex flex-col gap-2.5">
          <Badge tone={tone}>{label}</Badge>
          <h2 id={`t-${row.container}`} className="text-xl font-semibold">Atualizar {row.title} de {row.from} para {row.to}?</h2>
          <p className="text-sm text-muted">
            {breaking ? "O modelo encontrou uma breaking change nas release notes. Leia o trecho abaixo antes de continuar." : "O modelo não conseguiu dizer se esta atualização quebra algo. Leia as notas antes de continuar."}
          </p>
        </div>
        {breaking && row.excerpt ? (
          <div className="flex flex-col gap-2 rounded-lg border-l-[3px] border-breaking bg-breaking-bg px-4 py-3.5">
            <span className="text-xs font-medium text-breaking">Trecho de {row.to} · release notes</span>
            <p className="font-mono text-[13px]">“{row.excerpt}”</p>
          </div>
        ) : (
          <div className="rounded-lg border-l-[3px] border-unknown bg-unknown-bg px-4 py-3.5 text-[13px] font-medium">{row.reasonText ?? "Analisando as release notes…"}</div>
        )}
        <dl className="flex flex-col gap-1.5 text-[13px]">
          {meta.map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-[150px] shrink-0 text-muted">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <label className="flex items-center gap-2.5 text-[13px] font-medium">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="size-[18px] accent-breaking" />
          Li o trecho e já ajustei o que for preciso
        </label>
        <div className="mt-auto flex justify-end gap-2 md:mt-0">
          <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
          <Button variant="warning" disabled={!ack} onClick={onConfirm}>Atualizar mesmo assim</Button>
        </div>
      </div>
    </div>
  );
}
