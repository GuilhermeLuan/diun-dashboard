import Link from "next/link";
import { db } from "@/lib/db";
import { listLogs, type Level } from "@/lib/logs";
import { Badge, type Tone } from "@/components/ui";
import { PageTitle } from "@/components/page-title";
import { loadBoard } from "@/server/board";

const TONE: Record<Level, Tone> = { info: "info", warn: "breaking", error: "danger" };
const when = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ nivel?: string }> }) {
  const onlyErrors = (await searchParams).nivel === "erro";
  const events = listLogs(db(), onlyErrors);
  const { summary } = loadBoard(db(), new Date());
  const chip = (on: boolean) => `rounded-md px-3 py-1.5 text-[13px] font-medium ${on ? "bg-surface text-ink" : "text-muted"}`;
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pt-8 md:px-0">
      <PageTitle tab="logs" pending={summary.pending} />
      <nav className="flex w-fit gap-1 rounded-lg bg-surface-muted p-1">
        <Link href="/logs" className={chip(!onlyErrors)}>Tudo</Link>
        <Link href="/logs?nivel=erro" className={chip(onlyErrors)}>Só erros</Link>
      </nav>
      <section className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        {events.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted">Nenhum evento registrado.</p>
        ) : (
          events.map((e) => (
            <div key={e.id} data-testid="log-row" className="flex flex-col gap-1 border-b border-line px-6 py-3 text-[13px] last:border-b-0">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-xs text-muted">{when(e.at)}</span>
                <Badge tone={TONE[e.level as Level] ?? "unknown"}>{e.level}</Badge>
                <span className="text-xs text-muted">{e.area}</span>
                <span className="font-medium [overflow-wrap:anywhere]">{e.message}</span>
              </div>
              {e.detail && <pre className="whitespace-pre-wrap font-mono text-xs text-muted [overflow-wrap:anywhere]">{e.detail}</pre>}
            </div>
          ))
        )}
      </section>
    </main>
  );
}
