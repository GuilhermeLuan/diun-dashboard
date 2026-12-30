import { desc, eq, lt } from "drizzle-orm";
import { appLog, type Db } from "@/lib/db";

export type Level = "info" | "warn" | "error";
export type Area = "modelo" | "github" | "analise" | "atualizacao" | "inventario" | "host" | "backup" | "email";

const MAX_DETAIL = 2000;
export const LOG_LIMIT = 200;
export const RETENTION_MS = 14 * 86_400_000;

let printer: (line: string) => void = (line) => {
  if (process.env.LOG_STDOUT !== "off") console.log(line);
};
export const setLogPrinter = (fn: (line: string) => void) => { printer = fn; };

/** Values that must never reach a log: the env secrets and the user/password of the Ollama URL. */
function secrets(): string[] {
  const found = [process.env.DEEPSEEK_API_KEY, process.env.OPENCODE_API_KEY, process.env.GITHUB_TOKEN];
  try {
    const u = new URL(process.env.OLLAMA_BASE_URL ?? "");
    found.push(decodeURIComponent(u.username), decodeURIComponent(u.password));
  } catch { /* no URL or not a URL: nothing to take out */ }
  return found.filter((s): s is string => !!s);
}

// shortcut: a token inside the Ollama URL path or query is not redacted, only its user and password; upgrade if Ollama sits behind such a proxy
export function redact(text: string): string {
  return secrets().reduce((t, s) => t.split(s).join("***"), text).replace(/Bearer\s+[^\s"',;]+/gi, "Bearer ***");
}

/** An address as it may be logged: origin and path, no user, password or query. */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return redact(url);
  }
}

/** The only way to write a log: stored and printed, secrets taken out, and never throwing into the caller (LOG-14, LOG-15). */
export function logEvent(db: Db, level: Level, area: Area, message: string, detail?: string, now = new Date()): void {
  try {
    const msg = redact(message);
    const det = detail ? redact(detail).slice(0, MAX_DETAIL) : null;
    printer(`${now.toISOString()} ${level.toUpperCase()} ${area} ${msg}${det ? ` | ${det.replace(/\s*\n\s*/g, " / ")}` : ""}`);
    db.insert(appLog).values({ at: now, level, area, message: msg, detail: det }).run();
  } catch { /* a log that cannot be written must not change what the runner does */ }
}

export function listLogs(db: Db, onlyErrors = false) {
  const q = db.select().from(appLog);
  return (onlyErrors ? q.where(eq(appLog.level, "error")) : q).orderBy(desc(appLog.at), desc(appLog.id)).limit(LOG_LIMIT).all();
}

export function pruneLogs(db: Db, now = new Date()): void {
  try {
    db.delete(appLog).where(lt(appLog.at, new Date(now.getTime() - RETENTION_MS))).run();
  } catch { /* housekeeping must not stop the inventory */ }
}
