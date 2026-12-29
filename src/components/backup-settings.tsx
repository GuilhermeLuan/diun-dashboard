"use client";

import { useEffect, useState } from "react";
import type { BackupView } from "@/lib/backups";
import { Ack, Modal, ModalActions } from "./modal";
import { Button } from "./ui";

type Message = { text: string; ok: boolean };
const URL = "/api/settings/backup";
const row = "flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:p-6";

function Status({ message }: { message: Message | null }) {
  return message && <p role="status" className={`mt-1 text-[13px] leading-[18px] ${message.ok ? "text-ready" : "text-danger"}`}>{message.text}</p>;
}

export function BackupSettings({ initial }: { initial: BackupView }) {
  const [limit, setLimit] = useState(String(initial.limitGb));
  const [saved, setSaved] = useState<Message | null>(null);
  const [clearing, setClearing] = useState(initial.clearing);
  const [cleared, setCleared] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);

  useEffect(() => {
    if (!clearing) return;
    const t = setInterval(async () => {
      const res = await fetch(URL).catch(() => null);
      if (!res?.ok) return;
      const view = (await res.json()) as BackupView;
      if (view.clearing) return;
      setCleared(view.cleared);
      setClearing(false);
    }, 2000);
    return () => clearInterval(t);
  }, [clearing]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limitGb: limit.trim() ? Number(limit) : null }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { message?: string } | null;
    setSaved({ text: body?.message ?? "Não deu para salvar o limite.", ok: !!res?.ok });
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col self-start rounded-xl bg-surface max-lg:self-stretch">
      <form onSubmit={save} noValidate className={`${row} border-b border-line`}>
        <div>
          <h3 className="text-[15px] leading-5 font-semibold">Limite por backup</h3>
          <p className="text-[13px] leading-[18px] text-muted">Tamanho antes de compactar. Acima dele, a atualização não acontece.</p>
          <Status message={saved} />
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="relative max-md:flex-1">
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={20}
              step="any"
              aria-label="Limite por backup em GB"
              value={limit}
              onChange={(e) => { setLimit(e.target.value); setSaved(null); }}
              className="h-11 w-full appearance-none rounded-lg border border-line-control bg-surface pr-10 pl-3 text-sm font-medium text-ink tabular-nums [appearance:textfield] md:w-28 lg:h-9 [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] text-muted">GB</span>
          </span>
          <Button type="submit">Salvar limite</Button>
        </div>
      </form>
      <div className={row}>
        <div>
          <h3 className="text-[15px] leading-5 font-semibold">Limpar backups</h3>
          <p className="text-[13px] leading-[18px] text-muted">Apaga os arquivos guardados em todas as máquinas.</p>
          {/* no colour: the text may also say that a host did not answer */}
          {cleared && !clearing && <p role="status" className="mt-1 text-[13px] leading-[18px] font-medium">{cleared}</p>}
        </div>
        <Button variant="secondary" disabled={clearing} onClick={() => setDialog(true)}>{clearing ? "Limpando…" : "Limpar backups"}</Button>
      </div>
      {dialog && <ClearDialog onClose={() => setDialog(false)} onAsked={() => { setDialog(false); setCleared(null); setClearing(true); }} />}
    </div>
  );
}

function ClearDialog({ onClose, onAsked }: { onClose: () => void; onAsked: () => void }) {
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function confirm() {
    setBusy(true);
    setError(false);
    const res = await fetch(URL, { method: "DELETE" }).catch(() => null);
    if (res?.ok) return onAsked();
    setError(true);
    setBusy(false);
  }
  return (
    <Modal labelledBy="clear-backups" onClose={onClose}>
      <div className="flex flex-col gap-2">
        <h2 id="clear-backups" className="text-xl leading-[26px] font-semibold tracking-[-0.01em]">Apagar todos os backups?</h2>
        <p className="text-[15px] leading-[22px] text-muted">Se uma atualização recente estragou dados, não vai haver cópia daqui para restaurar. O Rollback continua funcionando: ele volta a imagem e o compose, não os dados.</p>
      </div>
      <Ack checked={ack} onChange={setAck}>Entendi que os backups não voltam</Ack>
      {error && <p role="alert" className="text-[13px] text-danger">Não deu para pedir a limpeza.</p>}
      <ModalActions>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="warning" disabled={!ack || busy} onClick={confirm}>Apagar backups</Button>
      </ModalActions>
    </Modal>
  );
}
