import { isIP } from "node:net";
import { eq } from "drizzle-orm";
import { emailNotification, setting, type Db } from "@/lib/db";
import { isValidEmail, MAX_RECIPIENTS, normalizeEmail } from "./email-address";

export type EmailMode = "all" | "security" | "breaking";
export type EmailSecurity = "starttls" | "tls" | "none";
export const EMAIL_MODES: EmailMode[] = ["all", "security", "breaking"];
export const EMAIL_SECURITIES: EmailSecurity[] = ["starttls", "tls", "none"];
export const EMAIL_CONFIG_KEY = "email_config";
export const EMAIL_TEST_KEY = "email_last_test";
export const DEFAULT_SENDER_NAME = "Diun Dashboard";
const MAX_HOST = 253;
const MAX_USER = 320;
const MAX_PASSWORD = 512;
const MAX_NAME = 100;
const CONTROL = /[\x00-\x1f\x7f]/;

/** The saved SMTP settings. `notifyFrom` (ms) keeps new deliveries from backfilling updates older than the last save. */
export type EmailConfig = {
  mode: EmailMode;
  host: string;
  port: number;
  security: EmailSecurity;
  user: string;
  password: string;
  senderName: string;
  senderEmail: string;
  recipients: string[];
  notifyFrom: number;
};

export type EmailFailureKind = "auth" | "connection" | "recipient" | "other";
export type EmailFailure = { kind: EmailFailureKind; title: string; detail: string };
export type EmailTestState = { ok: true; message: string } | { ok: false; error: EmailFailure };
export type EmailView = {
  mode: EmailMode;
  host: string;
  port: number | null;
  security: EmailSecurity;
  user: string;
  hasPassword: boolean;
  senderName: string;
  senderEmail: string;
  recipients: string[];
  configured: boolean;
  status: "empty" | "active" | "error";
  lastTest: EmailTestState | null;
};

const read = (db: Db, key: string) => db.select().from(setting).where(eq(setting.key, key)).get()?.value ?? null;
const put = (db: Db, key: string, value: string) => {
  db.insert(setting).values({ key, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
};

function hostOk(host: string): boolean {
  if (!host || host.length > MAX_HOST) return false;
  if (host.startsWith("[") || host.endsWith("]")) return /^\[[^\]]+\]$/.test(host) && isIP(host.slice(1, -1)) === 6;
  if (host.includes(":")) return isIP(host) === 6;
  return host.split(".").every((label) => label.length > 0 && label.length <= 63 && /^[A-Za-z0-9_-]+$/.test(label) && !label.startsWith("-") && !label.endsWith("-"));
}

function parseStoredConfig(raw: string | null): EmailConfig | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const { mode, host, port, security, user, password, senderName, senderEmail, recipients, notifyFrom } = o;
  if (typeof mode !== "string" || !EMAIL_MODES.includes(mode as EmailMode)) return null;
  if (typeof host !== "string" || !hostOk(host.trim())) return null;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (typeof security !== "string" || !EMAIL_SECURITIES.includes(security as EmailSecurity)) return null;
  if (typeof user !== "string" || user.length > MAX_USER || CONTROL.test(user)) return null;
  if (typeof password !== "string" || password.length > MAX_PASSWORD || /[\r\n\0]/.test(password)) return null;
  if ((user.length > 0) !== (password.length > 0)) return null;
  if (typeof senderName !== "string" || !senderName.trim() || senderName.length > MAX_NAME || CONTROL.test(senderName)) return null;
  if (typeof senderEmail !== "string" || !isValidEmail(senderEmail)) return null;
  if (!Array.isArray(recipients) || !recipients.length || recipients.length > MAX_RECIPIENTS) return null;
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const r of recipients) {
    if (typeof r !== "string" || !isValidEmail(r)) return null;
    const key = r.trim().toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    clean.push(r.trim());
  }
  if (typeof notifyFrom !== "number" || !Number.isFinite(notifyFrom) || notifyFrom < 0) return null;
  return {
    mode: mode as EmailMode,
    host: host.trim(),
    port,
    security: security as EmailSecurity,
    user,
    password,
    senderName: senderName.trim(),
    senderEmail: senderEmail.trim(),
    recipients: clean,
    notifyFrom,
  };
}

/** The valid saved configuration, or null when there is none (or the stored value is corrupt). */
export const readEmailConfig = (db: Db): EmailConfig | null => parseStoredConfig(read(db, EMAIL_CONFIG_KEY));

function parseTestState(raw: string | null): EmailTestState | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { ok?: unknown; message?: unknown; error?: unknown };
    if (!o || typeof o !== "object") return null;
    if (o.ok === true) return typeof o.message === "string" ? { ok: true, message: o.message } : null;
    if (o.ok !== false || !o.error || typeof o.error !== "object") return null;
    const e = o.error as { kind?: unknown; title?: unknown; detail?: unknown };
    if (!["auth", "connection", "recipient", "other"].includes(String(e.kind))) return null;
    if (typeof e.title !== "string" || typeof e.detail !== "string") return null;
    return { ok: false, error: { kind: e.kind as EmailFailureKind, title: e.title, detail: e.detail } };
  } catch {
    return null;
  }
}

export const readLastTest = (db: Db): EmailTestState | null => parseTestState(read(db, EMAIL_TEST_KEY));
export const saveLastTest = (db: Db, state: EmailTestState) => put(db, EMAIL_TEST_KEY, JSON.stringify(state));

export function emailView(db: Db): EmailView {
  const config = readEmailConfig(db);
  if (!config) {
    return {
      mode: "security", host: "", port: null, security: "starttls", user: "", hasPassword: false,
      senderName: "", senderEmail: "", recipients: [], configured: false, status: "empty", lastTest: null,
    };
  }
  const lastTest = readLastTest(db);
  return {
    mode: config.mode,
    host: config.host,
    port: config.port,
    security: config.security,
    user: config.user,
    hasPassword: !!config.password,
    senderName: config.senderName,
    senderEmail: config.senderEmail,
    recipients: config.recipients,
    configured: true,
    status: lastTest?.ok === false ? "error" : "active",
    lastTest,
  };
}

type ValidInput = Omit<EmailConfig, "notifyFrom">;

/** Validates a settings PUT body. A missing/empty password keeps the saved one, unless no auth is used. */
export function parseEmailSettings(body: unknown, existingPassword: string | null = null): { ok: true; value: ValidInput } | { ok: false; message: string } {
  const fail = (message: string) => ({ ok: false as const, message });
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Corpo inválido.");
  const b = body as Record<string, unknown>;
  if (typeof b.mode !== "string" || !EMAIL_MODES.includes(b.mode as EmailMode)) return fail("Escolha o que deve gerar aviso.");
  let host = "";
  if (typeof b.host === "string") host = b.host.trim();
  else if (b.host !== undefined && b.host !== null) return fail("Servidor SMTP inválido.");
  if (!host) return fail("Informe o servidor SMTP.");
  if (!hostOk(host)) return fail("Servidor SMTP inválido.");
  if (typeof b.port !== "number" || !Number.isInteger(b.port) || b.port < 1 || b.port > 65535) return fail("Informe uma porta entre 1 e 65535.");
  if (typeof b.security !== "string" || !EMAIL_SECURITIES.includes(b.security as EmailSecurity)) return fail("Escolha a segurança da conexão.");
  let user = "";
  if (typeof b.user === "string") user = b.user.trim();
  else if (b.user !== undefined && b.user !== null) return fail("Usuário inválido.");
  if (user.length > MAX_USER || CONTROL.test(user)) return fail("Usuário inválido.");
  if (b.password !== undefined && b.password !== null && typeof b.password !== "string") return fail("Senha do SMTP inválida.");
  const typed = typeof b.password === "string" ? b.password : "";
  let password = typed;
  if (user) {
    if (!password && existingPassword) password = existingPassword;
    if (!password) return fail("Informe a senha do SMTP.");
  } else {
    password = "";
  }
  if (password.length > MAX_PASSWORD || /[\r\n\0]/.test(password)) return fail("Senha do SMTP inválida.");
  let senderName = DEFAULT_SENDER_NAME;
  if (b.senderName !== undefined && b.senderName !== null && typeof b.senderName !== "string") return fail("Nome do remetente inválido.");
  if (typeof b.senderName === "string" && b.senderName.trim()) senderName = b.senderName.trim();
  if (senderName.length > MAX_NAME || CONTROL.test(senderName)) return fail("Nome do remetente inválido.");
  if (b.senderEmail !== undefined && b.senderEmail !== null && typeof b.senderEmail !== "string") return fail("Digite um e-mail válido para o remetente.");
  const senderEmail = typeof b.senderEmail === "string" ? normalizeEmail(b.senderEmail) : "";
  if (!senderEmail) return fail("Informe o e-mail do remetente.");
  if (!isValidEmail(senderEmail)) return fail("Digite um e-mail válido para o remetente.");
  if (!Array.isArray(b.recipients)) return fail("Lista de destinatários inválida.");
  if (b.recipients.length > MAX_RECIPIENTS) return fail(`Você pode cadastrar até ${MAX_RECIPIENTS} destinatários.`);
  const recipients: string[] = [];
  const seen = new Set<string>();
  for (const raw of b.recipients) {
    if (typeof raw !== "string") return fail("Digite um e-mail válido.");
    const recipient = normalizeEmail(raw);
    if (!isValidEmail(recipient)) return fail("Digite um e-mail válido.");
    const key = recipient.toLowerCase();
    if (seen.has(key)) return fail("Destinatários repetidos.");
    seen.add(key);
    recipients.push(recipient);
  }
  if (!recipients.length) return fail("Cadastre ao menos um destinatário.");
  return {
    ok: true,
    value: {
      mode: b.mode as EmailMode,
      host,
      port: b.port,
      security: b.security as EmailSecurity,
      user,
      password,
      senderName,
      senderEmail,
      recipients,
    },
  };
}

/** Validates and stores the whole configuration atomically; the manual test result belongs to the old configuration and is cleared. */
export function saveEmailSettings(db: Db, body: unknown, now = new Date()): { ok: true; message: string } | { ok: false; message: string } {
  const existing = readEmailConfig(db);
  const parsed = parseEmailSettings(body, existing?.password ?? null);
  if (!parsed.ok) return parsed;
  const config: EmailConfig = { ...parsed.value, notifyFrom: now.getTime() };
  const value = JSON.stringify(config);
  db.transaction((tx) => {
    tx.insert(setting).values({ key: EMAIL_CONFIG_KEY, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
    tx.delete(setting).where(eq(setting.key, EMAIL_TEST_KEY)).run();
    // a queued notice belongs to the old filter; it must not be sent after the filter changes
    if (existing && existing.mode !== config.mode) tx.delete(emailNotification).where(eq(emailNotification.status, "pending")).run();
  });
  return { ok: true, message: "Configuração salva." };
}
