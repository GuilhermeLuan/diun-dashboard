"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui";

/** Queues every green row through the same endpoint as each row's button; the first click asks, the second sends. */
export function UpdateSafe({ containers }: { containers: { container: string; host: string }[] }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!containers.length) return null;
  const n = containers.length;
  async function run() {
    setBusy(true);
    for (const { container, host } of containers) {
      await fetch("/api/updates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container, host }) }).catch(() => undefined);
    }
    setBusy(false);
    setArmed(false);
    router.refresh();
  }
  return (
    <div className="ml-auto flex items-center gap-2">
      {armed && !busy && <Button variant="ghost" onClick={() => setArmed(false)}>Cancelar</Button>}
      <Button variant="primary" disabled={busy} onClick={() => (armed ? run() : setArmed(true))}>
        {busy ? "Enfileirando…" : armed ? `Confirmar ${n} ${n === 1 ? "atualização" : "atualizações"}` : `Atualizar ${n} ${n === 1 ? "segura" : "seguras"}`}
      </Button>
    </div>
  );
}
