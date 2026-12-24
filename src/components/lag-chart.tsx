export type LagStatus = "failed" | "breaking" | "unknown" | "ready" | "progress";
export type LagItem = { key: string; title: string; days: number; status: LagStatus };

const STATUS: Record<LagStatus, [string, string]> = {
  failed: ["bg-danger", "Falhou"],
  breaking: ["bg-review", "Breaking change"],
  unknown: ["bg-muted", "Inconclusivo"],
  ready: ["bg-ready", "Pronto"],
  progress: ["bg-progress", "Em andamento"],
};
const TICKS = [1, 7, 14, 21];

/** One block per pending row, placed on the day count it has waited. */
export function LagChart({ items }: { items: LagItem[] }) {
  // room for the oldest row's block, never narrower than the 24 days of the design
  const span = Math.max(24, ...items.map((i) => i.days + 2));
  // day 1 is the first column; a row of today sits there too
  const day = (i: LagItem) => Math.max(1, i.days);
  const at = (d: number) => `${(d / span) * 100}%`;
  const columns = new Map<number, LagItem[]>();
  for (const i of items) columns.set(day(i), [...(columns.get(day(i)) ?? []), i]);
  const oldest = items.reduce((a, b) => (b.days > a.days ? b : a));
  const tallest = Math.max(3, ...[...columns.values()].map((c) => c.length));
  return (
    <section className="flex flex-col gap-3 rounded-xl bg-surface px-4 pt-4 pb-3 md:gap-4 md:px-6 md:pt-5 md:pb-4">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="flex-1 text-[15px] leading-5 font-semibold">Dias de atraso</h2>
        {Object.values(STATUS).map(([color, label]) => (
          <span key={label} className="hidden items-center gap-1.5 text-[13px] leading-[18px] text-muted md:flex">
            <span className={`size-2.5 rounded-[2px] ${color}`} />
            {label}
          </span>
        ))}
      </div>
      <div className="text-[13px] leading-[18px] text-muted">
        <ul className="relative h-[calc(var(--t)*14px+18px)] border-b border-selected md:h-[calc(var(--t)*20px+18px)]" style={{ "--t": tallest } as React.CSSProperties} aria-label="Serviços por dias de atraso">
          <li aria-hidden className="absolute inset-y-0 right-0 rounded-t-md bg-subtle" style={{ left: at(14.5) }}>
            <span className="hidden px-3 pt-2 md:block">mais de 14 dias</span>
          </li>
          {[...columns].flatMap(([d, column]) =>
            column.map((i, n) => (
              <li key={i.key} title={`${i.title}, ${i.days} dias`} className={`absolute size-3 -translate-x-1/2 rounded-[2px] md:h-[18px] md:w-10 md:max-w-[3.5%] md:min-w-3 md:rounded-[3px] ${STATUS[i.status][0]} bottom-[calc(2px+var(--n)*14px)] md:bottom-[calc(2px+var(--n)*20px)]`} style={{ left: at(d), "--n": n } as React.CSSProperties}>
                {/* the container's ribs */}
                <span aria-hidden className="absolute inset-y-1 right-[6px] left-[7px] hidden bg-[repeating-linear-gradient(90deg,#ffffff59_0_1px,transparent_1px_6.3px)] md:block" />
                <span className="sr-only">{`${i.title}, ${i.days} dias, ${STATUS[i.status][1]}`}</span>
              </li>
            )),
          )}
          {oldest.days > 14 && (
            <li aria-hidden className="absolute bottom-[calc(var(--n)*14px+4px)] -translate-x-1/2 font-medium whitespace-nowrap text-ink max-md:-translate-x-[85%] md:bottom-[calc(var(--n)*20px+4px)]" style={{ left: at(day(oldest)), "--n": columns.get(day(oldest))!.length } as React.CSSProperties}>
              {oldest.title}, {oldest.days} dias
            </li>
          )}
        </ul>
        <div aria-hidden className="relative h-[22px] md:h-[26px]">
          {TICKS.map((t) => (
            <span key={t} className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap" style={{ left: at(t) }}>
              {t}
              {t === 1 && <span className="hidden md:inline"> dia</span>}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
