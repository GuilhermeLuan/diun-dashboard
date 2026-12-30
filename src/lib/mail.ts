import { createTransport } from "nodemailer";
import type { EmailConfig, EmailFailure, EmailTestState } from "./email-settings";
import { buildTestEmail, type EmailContent } from "./email-template";

export type SendMail = (config: EmailConfig, recipient: string, content: EmailContent) => Promise<void>;

/** The nodemailer options for a saved configuration. TLS certificates are always verified. */
export function transportOptions(config: EmailConfig) {
  const host = config.host.startsWith("[") && config.host.endsWith("]") ? config.host.slice(1, -1) : config.host;
  return {
    host,
    port: config.port,
    secure: config.security === "tls",
    requireTLS: config.security === "starttls",
    ignoreTLS: config.security === "none",
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    tls: { rejectUnauthorized: true },
  };
}

/** Sends one message to one recipient. The recipient list is never put in a shared header. */
export async function sendMail(config: EmailConfig, recipient: string, content: EmailContent): Promise<void> {
  const transport = createTransport(transportOptions(config));
  try {
    await transport.sendMail({
      from: { name: config.senderName, address: config.senderEmail },
      to: recipient,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  } finally {
    transport.close();
  }
}

/** Maps a transport error to the short, safe message the settings screen shows in the failure banner. */
export function classifyMailError(error: unknown): EmailFailure {
  const e = (error ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code.toUpperCase() : "";
  const responseCode = Number(e.responseCode);
  const message = typeof e.message === "string" ? e.message : "";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNREFUSED", "ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH"].includes(code)) {
    return {
      kind: "connection",
      title: "Não foi possível conectar ao servidor SMTP.",
      detail: "Confira servidor, porta e segurança (STARTTLS ou TLS).",
    };
  }
  if (code === "EAUTH" || [530, 534, 535, 538].includes(responseCode) || /\b(authentication|auth failed|invalid login|credentials?)\b/i.test(message)) {
    return {
      kind: "auth",
      title: "O servidor recusou a autenticação.",
      detail: "Confira usuário e senha. Em contas com verificação em duas etapas, use uma senha de app.",
    };
  }
  if (code === "EENVELOPE" || [550, 551, 552, 553, 554].includes(responseCode) || /\b(recipient|mailbox|rcpt)\b/i.test(message)) {
    return {
      kind: "recipient",
      title: "O servidor recusou um destinatário.",
      detail: "Confira o endereço de destino e tente de novo.",
    };
  }
  if (/timed? ?out|connect(ion)? (refused|failed)|getaddrinfo|socket|greeting/i.test(message)) {
    return {
      kind: "connection",
      title: "Não foi possível conectar ao servidor SMTP.",
      detail: "Confira servidor, porta e segurança (STARTTLS ou TLS).",
    };
  }
  return {
    kind: "other",
    title: "Não foi possível enviar o e-mail.",
    detail: "Confira os dados do servidor e tente de novo.",
  };
}

/** One-line diagnostic for the Logs tab; never carries the SMTP password. */
export function mailErrorDetail(error: unknown, config?: Pick<EmailConfig, "password">): string {
  const e = (error ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
  let message = typeof e.message === "string" ? e.message : "erro desconhecido";
  if (config?.password) message = message.split(config.password).join("***");
  message = message.replace(/\s+/g, " ").trim().slice(0, 300);
  const code = typeof e.code === "string" ? e.code : "";
  const responseCode = typeof e.responseCode === "number" ? e.responseCode : Number(e.responseCode) || 0;
  return [code, responseCode ? String(responseCode) : "", message].filter(Boolean).join(" · ");
}

/** Sends the manual test once to each registered recipient. Stops on the first failure. */
export async function sendTestEmails(config: EmailConfig, send: SendMail = sendMail): Promise<EmailTestState> {
  if (!config.recipients.length) {
    return { ok: false, error: { kind: "other", title: "Nenhum destinatário cadastrado.", detail: "Cadastre ao menos um destinatário e salve antes de testar." } };
  }
  const content = buildTestEmail({ dashboardUrl: undefined });
  try {
    for (const recipient of config.recipients) await send(config, recipient, content);
  } catch (e) {
    return { ok: false, error: classifyMailError(e) };
  }
  const n = config.recipients.length;
  return { ok: true, message: n === 1 ? "Teste enviado para 1 destinatário." : `Teste enviado para ${n} destinatários.` };
}
