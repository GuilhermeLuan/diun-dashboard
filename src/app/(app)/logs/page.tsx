import Link from "next/link";
import { db } from "@/lib/db";
import { listLogs, LOG_LIMIT, RETENTION_MS, type Level } from "@/lib/logs";
import { dayLabel } from "@/lib/time";
import { Group, PageHeader, State, type Tone } from "@/components/ui";

const TONE: Record<Level, Tone> = { info: "info", warn: "breaking", error: "failed" };
const clock = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ nivel?: string }> }) {
  const onlyErrors = (await searchParams).nivel === "erro";
  const now = new Date();
  const days = new Map<string, ReturnType<typeof listLogs>>();
  for (const e of listLogs(db(), onlyErrors)) {
    const label = dayLabel(e.at, now);
    days.set(label, [...(days.get(label) ?? []), e]);
  }
  const chip = (on: boolean) => `rounded-[5px] px-3 py-1 text-sm font-medium ${on ? "bg-surface text-ink" : "text-muted"}`;
  return (
    <main className="mx-auto flex max-w-[1232px] flex-col gap-6 px-4 py-6 md:gap-8 md:py-12">
      <PageHeader title="Logs" subtitle={`Os ${LOG_LIMIT} eventos mais recentes, guardados por ${RETENTION_MS / 86_400_000} dias.`}>
        <nav className="flex gap-1 rounded-lg bg-selected p-1">
          <Link href="/logs" aria-current={onlyErrors ? undefined : "page"} className={chip(!onlyErrors)}>Tudo</Link>
          <Link href="/logs?nivel=erro" aria-current={onlyErrors ? "page" : undefined} className={chip(onlyErrors)}>Só erros</Link>
        </nav>
      </PageHeader>
      {!days.size && <p className="rounded-xl bg-surface px-5 py-6 text-sm text-muted">Nenhum evento registrado.</p>}
      {[...days].map(([label, events]) => (
        <Group key={label} title={label}>
          {events.map((e) => (
            <div key={e.id} data-testid="log-row" className="flex flex-wrap items-start gap-x-4 gap-y-1 border-b border-line px-4 py-3 text-[13px] leading-[18px] last:border-b-0 md:flex-nowrap md:px-5">
              <span className="w-[76px] shrink-0 font-mono tracking-[-0.01em] text-muted">{clock(e.at)}</span>
              <span className="flex w-[72px] shrink-0"><State tone={TONE[e.level as Level] ?? "info"}>{e.level}</State></span>
              <span className="w-[92px] shrink-0 text-muted">{e.area}</span>
              <div className="flex w-full min-w-0 flex-col gap-1 md:w-auto md:flex-1">
                <span className="font-medium [overflow-wrap:anywhere]">{e.message}</span>
                {e.detail && <pre className="font-mono text-xs leading-[18px] tracking-[-0.01em] whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{e.detail}</pre>}
              </div>
            </div>
          ))}
        </Group>
      ))}
    </main>
  );
}
