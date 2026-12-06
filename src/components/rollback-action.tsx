"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button } from "./ui";

export type RollbackView = {
  id: number;
  title: string;
  /** the version this update installed, and the one it replaced */
  from: string;
  to: string;
  backup: string | null;
};

const UNDO = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11";

/** "Rollback" in "Histórico", with the confirmation dialog; a disabled one says why. */
export function RollbackAction({ view, enabled }: { view: RollbackView; enabled: boolean }) {
  const [dialog, setDialog] = useState(false);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Button variant="secondary" disabled={!enabled} onClick={() => setDialog(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d={UNDO} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Rollback
      </Button>
      {!enabled && <span className="max-w-[150px] text-[11px] leading-[14px] text-muted">Imagem antiga removida do host</span>}
      {dialog && <RollbackDialog view={view} onClose={() => setDialog(false)} />}
    </div>
  );
}

function RollbackDialog({ view, onClose }: { view: RollbackView; onClose: () => void }) {
  const router = useRouter();
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = view.backup ? view.backup.split("/").pop()! : null;
  const meta: [string, React.ReactNode][] = [
    ["Imagem anterior", "disponível no host"],
    ["Backup antes do update", file ? <span key="b" className="font-mono text-xs">{file}</span> : "sem backup"],
    ["Se falhar", "o serviço fica como está e a linha mostra “Precisa de atenção”"],
    ["Depois", `a linha volta a oferecer ${view.from}; use “Ignorar versão” para esconder`],
  ];
  async function confirm() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/updates/${view.id}/rollback`, { method: "POST" });
    if (res.status === 202) {
      onClose();
      router.push("/");
      return;
    }
    setError((await res.json().catch(() => ({}))).message ?? "Não deu para pedir o rollback.");
    setBusy(false);
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0d0f]/45 md:items-start md:p-4 md:pt-20">
      <div role="dialog" aria-modal="true" aria-labelledby={`rb-${view.id}`} className="flex h-full w-full flex-col gap-5 overflow-y-auto bg-surface p-7 shadow-[0_16px_48px_rgba(0,0,0,0.18)] md:h-auto md:max-w-[560px] md:rounded-[14px]">
        <div className="flex flex-col gap-2.5">
          <Badge tone="breaking">Rollback</Badge>
          <h2 id={`rb-${view.id}`} className="text-xl font-semibold">Voltar {view.title} de {view.from} para {view.to}?</h2>
          <p className="text-sm text-muted">A imagem e o compose da versão anterior voltam e o serviço é recriado. Os dados dos volumes não são restaurados.</p>
        </div>
        <div className="flex overflow-hidden rounded-lg bg-breaking-bg">
          <span className="w-[3px] shrink-0 bg-breaking" />
          <div className="flex flex-col gap-1.5 px-4 py-3.5">
            <span className="text-xs font-medium text-breaking">Atenção · dados</span>
            <p className="text-[13px] leading-[19px]">Se {view.from} alterou o banco, {view.to} pode não subir com ele. O backup feito antes da atualização está em disco; restaurá-lo é manual.</p>
          </div>
        </div>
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
          Entendi que os dados não serão restaurados
        </label>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div className="mt-auto flex justify-end gap-2 md:mt-0">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="warning" disabled={!ack || busy} onClick={confirm}>Voltar para {view.to}</Button>
        </div>
      </div>
    </div>
  );
}
