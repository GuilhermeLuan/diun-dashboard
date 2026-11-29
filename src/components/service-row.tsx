"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Arrow, Badge, Button, type Tone, type Variant } from "./ui";

export type RowView = {
  container: string;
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

  useEffect(() => setRunning(row.running), [row.running]);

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
    const res = await fetch("/api/updates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: row.container }) });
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
    const res = await fetch("/api/updates/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: row.container }) });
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

  return (
    <div data-testid="service-row" data-container={row.container} className="flex flex-col gap-3 border-b border-line px-4 py-4 last:border-b-0 md:flex-row md:items-center md:gap-6 md:px-6 md:py-3">
      <div className="flex flex-col gap-1 md:w-60 md:shrink-0">
        <span className="text-[15px] font-semibold">{row.title}</span>
        <span className="text-xs text-muted">{row.subtitle}</span>
      </div>
      <div className="flex items-center gap-2 font-mono text-[13px] md:w-[200px] md:shrink-0">
        <span className="text-muted">{row.from}</span>
        <Arrow />
        <span className="font-medium">{row.to}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Badge tone={badge[0]}>{badge[1]}</Badge>
        <p title={summary} className="line-clamp-3 text-[13px] text-muted [overflow-wrap:anywhere]">{summary}</p>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1 self-start md:w-[190px] md:shrink-0 md:flex-col md:items-stretch md:self-auto">
        {row.actionable && (
          <Button variant={button[0]} disabled={!!running} onClick={onAction}>
            {button[1]}
          </Button>
        )}
        <div className="flex gap-1 md:justify-center">
          <Button variant="ghost" className="px-2 py-1 text-xs" disabled={!!running || checking} onClick={recheck} title="Atualizei fora do dashboard: reler os containers agora">
            {checking ? "Verificando…" : "Já atualizei"}
          </Button>
          <Button variant="ghost" className="px-2 py-1 text-xs" disabled={!!running} onClick={dismiss} title="Esconder esta versão até sair uma mais nova">
            Ignorar versão
          </Button>
        </div>
      </div>
      {dialog && <ConfirmDialog row={row} onCancel={() => setDialog(false)} onConfirm={queue} />}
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
            {breaking ? "O DeepSeek encontrou uma breaking change nas release notes. Leia o trecho abaixo antes de continuar." : "O DeepSeek não conseguiu dizer se esta atualização quebra algo. Leia as notas antes de continuar."}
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
