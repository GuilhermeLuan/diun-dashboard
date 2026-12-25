"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import alert from "./icons/alert.svg";
import { Ack, Meta, Modal, ModalActions } from "./modal";
import { Button, Icon } from "./ui";

export type RollbackView = {
  id: number;
  title: string;
  /** the version this update installed, and the one it replaced */
  from: string;
  to: string;
  backup: string | null;
};

/** "Rollback" in "Histórico", with the confirmation dialog; the row says why a disabled one is. */
export function RollbackAction({ view, enabled }: { view: RollbackView; enabled: boolean }) {
  const [dialog, setDialog] = useState(false);
  return (
    <>
      <Button variant="secondary" disabled={!enabled} onClick={() => setDialog(true)} className="w-full lg:w-auto">Rollback</Button>
      {dialog && <RollbackDialog view={view} onClose={() => setDialog(false)} />}
    </>
  );
}

function RollbackDialog({ view, onClose }: { view: RollbackView; onClose: () => void }) {
  const router = useRouter();
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = view.backup ? view.backup.split("/").pop()! : null;
  const meta: [string, React.ReactNode, string?][] = [
    ["Imagem anterior", "disponível no host"],
    ["Backup do update", file ? <span key="b" className="font-mono tracking-[-0.01em]">{file}</span> : "sem backup"],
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
    <Modal labelledBy={`rb-${view.id}`} onClose={onClose}>
      <div className="flex flex-col gap-2">
        <h2 id={`rb-${view.id}`} className="text-xl leading-[26px] font-semibold tracking-[-0.01em]">Voltar {view.title} de {view.from} para {view.to}?</h2>
        <p className="text-[15px] leading-[22px] text-muted">A imagem e o compose da versão anterior voltam e o serviço é recriado.</p>
      </div>
      <div className="flex flex-col gap-2 rounded-lg bg-review-bg px-4 py-3">
        <span className="flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-review">
          <Icon icon={alert} />
          Os dados dos volumes não voltam
        </span>
        <p className="text-[13px] leading-[18px]">Se {view.from} alterou o banco, {view.to} pode não subir com ele. {file ? "O backup feito antes da atualização está em disco; restaurá-lo é manual." : "Não há backup desta atualização para restaurar."}</p>
      </div>
      <Meta items={meta} />
      <Ack checked={ack} onChange={setAck}>Entendi que os dados não serão restaurados</Ack>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <ModalActions>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="warning" disabled={!ack || busy} onClick={confirm}>Voltar para {view.to}</Button>
      </ModalActions>
    </Modal>
  );
}
