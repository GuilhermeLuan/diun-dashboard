"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui";

/** Asks for every row whose analysis failed to be read again; shown only while there is one. */
export function ReanalyzeFailed({ count }: { count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!count) return null;
  async function run() {
    setBusy(true);
    await fetch("/api/analyses/rerun", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ failed: true }) }).catch(() => undefined);
    setBusy(false);
    router.refresh();
  }
  return (
    <Button variant="secondary" disabled={busy} onClick={run}>
      Reanalisar falhas · {count}
    </Button>
  );
}
