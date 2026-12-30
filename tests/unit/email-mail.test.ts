import { describe, expect, test } from "vitest";
import type { EmailConfig } from "@/lib/email-settings";
import { classifyMailError, mailErrorDetail, sendTestEmails, transportOptions, type SendMail } from "@/lib/mail";

const config: EmailConfig = {
  mode: "security", host: "smtp.exemplo.com", port: 587, security: "starttls", user: "avisos@exemplo.com", password: "segredo",
  senderName: "Diun Dashboard", senderEmail: "avisos@exemplo.com", recipients: ["a@b.co", "c@d.co"], notifyFrom: 1,
};

describe("SMTP transport options", () => {
  test("maps STARTTLS, TLS and no encryption", () => {
    expect(transportOptions(config)).toMatchObject({ host: "smtp.exemplo.com", port: 587, secure: false, requireTLS: true, ignoreTLS: false, auth: { user: "avisos@exemplo.com", pass: "segredo" }, tls: { rejectUnauthorized: true }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
    expect(transportOptions({ ...config, security: "tls" })).toMatchObject({ secure: true, requireTLS: false, ignoreTLS: false });
    expect(transportOptions({ ...config, security: "none" })).toMatchObject({ secure: false, requireTLS: false, ignoreTLS: true });
  });
  test("omits auth for a relay without credentials", () => {
    const options = transportOptions({ ...config, user: "", password: "" });
    expect(options.auth).toBeUndefined();
  });
  test("strips the brackets of an IPv6 literal for nodemailer and leaves hosts alone", () => {
    expect(transportOptions({ ...config, host: "[::1]" }).host).toBe("::1");
    expect(transportOptions({ ...config, host: "::1" }).host).toBe("::1");
    expect(transportOptions({ ...config, host: "smtp.exemplo.com" }).host).toBe("smtp.exemplo.com");
  });
});

describe("SMTP failure mapping", () => {
  test.each([
    [{ code: "EAUTH" }, "auth"],
    [{ responseCode: 535 }, "auth"],
    [{ message: "Invalid login: 535 Authentication failed" }, "auth"],
    [{ code: "ETIMEDOUT" }, "connection"],
    [{ code: "ETIMEDOUT", message: "connect ETIMEDOUT smtp.auth.example.com:587" }, "connection"],
    [{ code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:587" }, "connection"],
    [{ message: "getaddrinfo ENOTFOUND smtp.exemplo.com" }, "connection"],
    [{ code: "EENVELOPE", responseCode: 550 }, "recipient"],
    [{ message: "550 5.1.1 mailbox unavailable" }, "recipient"],
    [{ name: "AbortError" }, "connection"],
    [{ name: "TimeoutError" }, "connection"],
    [{ code: "EABORT" }, "connection"],
    [new Error("boom"), "other"],
    [null, "other"],
  ])("maps %j to %s", (error, kind) => {
    const failure = classifyMailError(error);
    expect(failure.kind).toBe(kind);
    expect(failure.title.length).toBeGreaterThan(0);
    expect(failure.detail.length).toBeGreaterThan(0);
  });

  test("an aborted send reports the runner-safe timeout message", () => {
    expect(classifyMailError({ name: "AbortError", code: "EABORT" })).toEqual({
      kind: "connection", title: "O servidor SMTP não respondeu a tempo.",
      detail: "O envio foi interrompido para não prender o runner. Confira servidor, porta e segurança.",
    });
  });

  test("auth failure carries the approved detail", () => {
    expect(classifyMailError({ code: "EAUTH" })).toEqual({
      kind: "auth", title: "O servidor recusou a autenticação.",
      detail: "Confira usuário e senha. Em contas com verificação em duas etapas, use uma senha de app.",
    });
  });

  test("diagnostic also strips AUTH payloads and encoded forms of the password", () => {
    const plain = Buffer.from(`\0${config.user}\0${config.password}`).toString("base64");
    const login = Buffer.from(config.password).toString("base64");
    const detail = mailErrorDetail({ code: "EAUTH", responseCode: 535, message: `535 failed AUTH PLAIN ${plain} AUTH LOGIN ${login} echoed ${login} ${"A".repeat(40)}` }, config);
    expect(detail).not.toContain(config.password);
    expect(detail).not.toContain(plain);
    expect(detail).not.toContain(login);
    expect(detail).not.toContain("A".repeat(40));
  });

  test("diagnostic strips every occurrence of the SMTP password, collapses newlines and truncates", () => {
    const detail = mailErrorDetail({ code: "EAUTH", responseCode: 535, message: `falhou com segredo\nsegredo outra vez ${"segredo ".repeat(80)}` }, config);
    expect(detail).toContain("EAUTH");
    expect(detail).toContain("535");
    expect(detail).not.toContain("segredo");
    expect(detail).toContain("***");
    expect(detail).not.toContain("\n");
    expect(detail.length).toBeLessThanOrEqual(330);
  });
});

describe("manual test e-mails", () => {
  test("send one message per recipient and report the count", async () => {
    const sent: { to: string; subject: string; html: string }[] = [];
    const send: SendMail = async (_config, recipient, content) => { sent.push({ to: recipient, subject: content.subject, html: content.html }); };
    expect(await sendTestEmails(config, send)).toEqual({ ok: true, message: "Teste enviado para 2 destinatários." });
    expect(sent.map((m) => m.to)).toEqual(["a@b.co", "c@d.co"]);
    expect(sent.every((m) => m.subject === "Teste de envio · Diun Dashboard")).toBe(true);
    expect(sent[0].html).not.toContain("c@d.co");
    expect(await sendTestEmails({ ...config, recipients: ["a@b.co"] }, send)).toEqual({ ok: true, message: "Teste enviado para 1 destinatário." });
  });

  test("stops at the first rejected recipient and returns the classified failure", async () => {
    const sent: string[] = [];
    const send: SendMail = async (_config, recipient) => {
      sent.push(recipient);
      if (recipient === "c@d.co") throw Object.assign(new Error("553 rejected"), { responseCode: 553 });
    };
    expect(await sendTestEmails(config, send)).toEqual({
      ok: false,
      error: { kind: "recipient", title: "O servidor recusou um destinatário.", detail: "Confira o endereço de destino e tente de novo." },
    });
    expect(sent).toEqual(["a@b.co", "c@d.co"]);
  });

  test("empty recipient list is refused without connecting", async () => {
    let calls = 0;
    const result = await sendTestEmails({ ...config, recipients: [] }, async () => { calls++; });
    expect(result.ok).toBe(false);
    expect(calls).toBe(0);
  });
});
