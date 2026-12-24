const TZ = "America/Sao_Paulo";

/** `YYYY-MM-DD` of the instant in São Paulo. */
export function spDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** The heading of an instant's São Paulo day: "Hoje", "Ontem" or `dd/mm`. */
export function dayLabel(d: Date, now: Date): string {
  const day = spDay(d);
  if (day === spDay(now)) return "Hoje";
  if (day === spDay(new Date(now.getTime() - 86_400_000))) return "Ontem";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }).format(d);
}

/** `HH:mm` of the instant in São Paulo. */
export function spClock(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
}
