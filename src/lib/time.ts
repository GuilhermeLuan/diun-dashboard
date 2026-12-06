const TZ = "America/Sao_Paulo";

/** `YYYY-MM-DD` of the instant in São Paulo. */
export function spDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function formatWhen(d: Date, now: Date): string {
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
  const day = spDay(d);
  if (day === spDay(now)) return `hoje ${time}`;
  if (day === spDay(new Date(now.getTime() - 86_400_000))) return `ontem ${time}`;
  const dm = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }).format(d);
  return `${dm} ${time}`;
}

/** `HH:mm` of the instant in São Paulo. */
export function spClock(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
}
