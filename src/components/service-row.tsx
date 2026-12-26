"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PanelView } from "@/lib/panel";
import chevronDown from "./icons/chevron-down.svg";
import chevronRight from "./icons/chevron-right.svg";
import external from "./icons/external.svg";
import alert from "./icons/alert.svg";
import shield from "./icons/shield.svg";
import { Ack, Meta, Modal, ModalActions } from "./modal";
import { RowMenu } from "./row-menu";
import { Button, Icon, State, Version, type Tone, type Variant } from "./ui";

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
  daysBehind: number;
};

const VERDICT: Record<RowView["verdict"], [Tone, string]> = {
  safe: ["ready", "Seguro"],
  breaking: ["breaking", "Breaking change"],
  unknown: ["unknown", "Inconclusivo"],
  analyzing: ["progress", "Analisando"],
};
const ATTENTION: Record<string, [Tone, string]> = {
  rolled_back: ["reverted", "Rollback feito"],
  rollback_unhealthy: ["failed", "Precisa de atenção"],
  backup_failed: ["failed", "Backup falhou"],
  failed: ["failed", "Falhou"],
};

export function ServiceRow({ row }: { row: RowView }) {
  const router = useRouter();
  const [running, setRunning] = useState<number | null>(row.running);
  const [dialog, setDialog] = useState<{ noBackup: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);
  const post = (path: string, extra = {}) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: row.container, host: row.host, ...extra }) });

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

  async function queue(skipBackup = false) {
    setDialog(null);
    setError(null);
    const res = await post("/api/updates", { skipBackup });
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
  const onAction = () => (needsConfirm ? setDialog({ noBackup: false }) : queue());

  // a safe row says nothing: its section already does; a notice-only row only shows what changes a decision
  const quiet = row.verdict === "safe" || (!row.actionable && row.verdict !== "breaking");
  let state: [Tone, string] | null = quiet ? null : VERDICT[row.verdict];
  let summary = row.verdict === "analyzing" && row.actionable ? "Lendo as release notes…" : row.summary;
  let button: [Variant, string] | null = row.actionable ? ["secondary", row.verdict === "safe" || row.verdict === "analyzing" ? "Atualizar" : "Revisar"] : null;
  if (row.attention) {
    state = ATTENTION[row.attention.outcome] ?? ["failed", "Precisa de atenção"];
    summary = row.attention.detail ?? summary;
    if (button) button = ["secondary", "Tentar de novo"];
  }
  if (running) {
    state = ["progress", "Atualizando"];
    summary = "Backup, recriação e health check em andamento…";
    button = null;
  }
  if (row.rollingBack) {
    state = ["progress", "Revertendo"];
    summary = "Recriando o serviço e esperando o health check…";
    button = null;
  }
  if (row.offline) {
    state = ["unknown", "Offline"];
    if (button) button = ["secondary", "Atualizar"];
    summary = `${row.host} não respondeu desde ${row.offline}. Mostrando o último estado conhecido.`;
  }
  const blocked = !!running || !!row.offline || row.rollingBack;
  const toggle = (e: React.MouseEvent) => {
    // the buttons act on their own; only the chevron, a button too, opens the panel like the rest of the row
    const hit = (e.target as HTMLElement).closest("button, a, dialog");
    if (hit && !hit.hasAttribute("data-chevron")) return;
    setOpen((o) => !o);
  };
  const panelId = `panel-${row.container}-${row.host}`;

  return (
    <div className="border-b border-line last:border-b-0 last:[&>[data-testid=notes-panel]]:rounded-b-xl">
      <div data-testid="service-row" data-container={row.container} data-host={row.host} data-no-action={button ? undefined : true} onClick={toggle} className="service-row cursor-pointer">
        <button type="button" data-chevron data-testid="row-chevron" aria-expanded={open} aria-controls={panelId} aria-label={`Notas de ${row.title}`} className="cursor-pointer justify-self-end [grid-area:chev] lg:justify-self-start">
          <Icon icon={open ? chevronDown : chevronRight} />
        </button>
        <div className="flex min-w-0 flex-col gap-0.5 [grid-area:name]">
          <span className="text-[15px] leading-5 font-semibold">{row.title}</span>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-[18px] text-muted [overflow-wrap:anywhere]">
            {row.subtitle}
            {row.hostTag && <span data-testid="host-tag" className="rounded bg-selected px-1.5 text-xs font-medium whitespace-nowrap text-ink">{row.hostTag}</span>}
          </span>
        </div>
        <Version from={row.from} to={row.to} className="min-w-0 [grid-area:ver]" />
        <div className="flex min-w-0 flex-col gap-1 [grid-area:status]">
          {(state || (row.security && !row.offline)) && (
            <div className="flex flex-wrap gap-3">
              {state && <State tone={state[0]}>{state[1]}</State>}
              {row.security && !row.offline && <State tone="security">Segurança</State>}
            </div>
          )}
          <p title={summary} className="line-clamp-3 text-[13px] leading-[18px] text-muted [overflow-wrap:anywhere]">{summary}</p>
          {checking && <p role="status" className="text-[13px] leading-[18px] text-progress">Relendo os containers…</p>}
          {row.offline && row.actionable && <p className="text-[13px] leading-[18px] text-muted">Indisponível: host offline</p>}
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        </div>
        <span className="text-right text-[13px] leading-[18px] font-medium whitespace-nowrap [grid-area:days] max-lg:-mr-5">{row.daysBehind} {row.daysBehind === 1 ? "dia" : "dias"}</span>
        {button && (
          <div className="flex [grid-area:action] lg:justify-end">
            <Button variant={button[0]} disabled={blocked} onClick={onAction} className="w-full lg:w-auto">{button[1]}</Button>
          </div>
        )}
        <div className="row-more justify-self-end [grid-area:more]">
          <RowMenu
            title={row.title}
            items={[
              ...(button && row.attention?.outcome === "backup_failed" ? [{ icon: "alert" as const, label: "Atualizar sem backup", note: "Segue sem copiar os volumes", disabled: blocked, run: () => setDialog({ noBackup: true }) }] : []),
              { icon: "refresh", label: row.reanalyzing ? "Analisando…" : "Analisar de novo", note: "Lê as release notes outra vez", disabled: row.reanalyzing, run: reanalyze },
              { icon: "check", label: checking ? "Verificando…" : "Já atualizei", note: "Relê os containers agora", disabled: blocked || checking, run: recheck },
              { icon: "hide", label: `Ignorar ${row.to}`, note: "Volta quando sair versão nova", disabled: blocked, run: dismiss },
            ]}
          />
        </div>
      </div>
      {dialog && <ConfirmDialog row={row} noBackup={dialog.noBackup} onCancel={() => setDialog(null)} onConfirm={() => queue(dialog.noBackup)} />}
      {open && <NotesPanel id={panelId} row={row} />}
    </div>
  );
}

const NOTES_LINK = "font-medium underline underline-offset-2 [overflow-wrap:anywhere]";

function Cite({ tone, title, text }: { tone: "security" | "breaking"; title: string; text: string }) {
  const security = tone === "security";
  return (
    <div data-testid={`cite-${tone}`} className={`flex flex-col gap-2 rounded-lg px-4 py-3 ${security ? "bg-security/10" : "bg-review-bg"}`}>
      <span className={`flex items-center gap-1.5 text-[13px] leading-[18px] font-medium ${security ? "text-security" : "text-review"}`}>
        <Icon icon={security ? shield : alert} />
        {title}
      </span>
      <p className="font-mono text-[13px] leading-[18px] tracking-[-0.01em] [overflow-wrap:anywhere]">“{text}”</p>
    </div>
  );
}

/** What the analysis already holds, in place; it asks nothing new. */
function NotesPanel({ id, row }: { id: string; row: RowView }) {
  const p = row.panel;
  return (
    <div id={id} data-testid="notes-panel" className="flex flex-col gap-6 bg-subtle px-4 pt-5 pb-6 lg:flex-row lg:gap-12 lg:pr-6 lg:pl-[52px]">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className={`text-[15px] leading-[22px] ${p.muted ? "text-muted" : ""}`}>{p.text}</p>
        {p.securityExcerpt && <Cite tone="security" title={`Correção de segurança em ${row.to}`} text={p.securityExcerpt} />}
        {p.breakingExcerpt && <Cite tone="breaking" title={`Trecho de ${row.to}`} text={p.breakingExcerpt} />}
      </div>
      <div className="flex flex-col gap-4 text-[13px] leading-[18px] lg:w-[300px] lg:shrink-0">
        <div className="flex flex-col gap-1">
          <span className="font-medium text-muted">{p.releasesLabel}</span>
          <span className={p.releases.length ? "font-mono tracking-[-0.01em]" : "text-muted"}>{p.releases.join(", ") || p.noneLabel}</span>
        </div>
        {p.notesUrl && (
          <div className="flex flex-col items-start gap-1">
            <span className="font-medium text-muted">Notas completas</span>
            <a href={p.notesUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1">
              <span className={NOTES_LINK}>{p.notesUrl.replace("https://github.com/", "")}</span>
              <Icon icon={external} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function ConfirmDialog({ row, noBackup, onCancel, onConfirm }: { row: RowView; noBackup: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [ack, setAck] = useState(false);
  const breaking = row.verdict === "breaking";
  const id = `t-${row.container}-${row.host}`;
  const meta: [string, React.ReactNode, string?][] = [
    [row.panel.releasesLabel, row.panel.releases.length ? <span className="font-mono tracking-[-0.01em]">{row.panel.releases.slice().reverse().join(", ")}</span> : row.panel.noneLabel, "max-md:hidden"],
    ["Antes de atualizar", noBackup ? "nenhum backup" : "backup de volumes (máx. 2 GB)"],
    ["Se falhar", `volta para ${row.from} e restaura o compose`],
  ];
  if (row.panel.notesUrl) meta.push(["Notas completas", <a key="l" href={row.panel.notesUrl} target="_blank" rel="noreferrer" className="font-medium [overflow-wrap:anywhere]">{row.panel.notesUrl.replace("https://", "")}</a>]);
  return (
    <Modal labelledBy={id} onClose={onCancel}>
      <div className="flex flex-col gap-2">
        <h2 id={id} className="text-xl leading-[26px] font-semibold tracking-[-0.01em]">Atualizar {row.title} de {row.from} para {row.to}{noBackup && " sem backup"}?</h2>
        <p className="text-[15px] leading-[22px] text-muted">
          {row.verdict === "safe" ? "O último backup falhou. Esta atualização segue sem ele." : breaking ? "O modelo encontrou uma breaking change. Leia o trecho antes de continuar." : "O modelo não conseguiu dizer se esta atualização quebra algo. Leia as notas antes de continuar."}
        </p>
      </div>
      {noBackup && (
        <div className="flex flex-col gap-2 rounded-lg bg-review-bg px-4 py-3">
          <span className="flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-review">
            <Icon icon={alert} />
            Sem cópia dos dados
          </span>
          <p className="text-[13px] leading-[18px]">Se {row.to} alterar os dados e falhar, a versão anterior volta, mas os dados não.</p>
        </div>
      )}
      {row.verdict === "safe" ? null : breaking && row.excerpt ? (
        <Cite tone="breaking" title={`Trecho de ${row.to}`} text={row.excerpt} />
      ) : (
        <div className="flex flex-col gap-2 rounded-lg bg-subtle px-4 py-3">
          <State tone={VERDICT[row.verdict][0]}>{VERDICT[row.verdict][1]}</State>
          <p className="text-[13px] leading-[18px]">{row.reasonText ?? "Analisando as release notes…"}</p>
        </div>
      )}
      <Meta items={meta} />
      <Ack checked={ack} onChange={setAck}>{noBackup ? (row.verdict === "safe" ? "Aceito atualizar sem backup" : "Li o trecho, já ajustei o que for preciso e aceito atualizar sem backup") : "Li o trecho e já ajustei o que for preciso"}</Ack>
      <ModalActions>
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="warning" disabled={!ack} onClick={onConfirm}>Atualizar mesmo assim</Button>
      </ModalActions>
    </Modal>
  );
}
