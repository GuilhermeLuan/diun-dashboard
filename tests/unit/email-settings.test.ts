import { describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { setting } from "@/lib/db";
import { isValidEmail, normalizeEmail } from "@/lib/email-address";
import { emailView, parseEmailSettings, readEmailConfig, readLastTest, saveEmailSettings, saveLastTest } from "@/lib/email-settings";
import { tempDb } from "../helpers/db";

const body = {
  mode: "security",
  host: "smtp.exemplo.com",
  port: 587,
  security: "starttls",
  user: "avisos@exemplo.com",
  password: "segredo-do-smtp",
  senderName: "Diun Dashboard",
  senderEmail: "avisos@exemplo.com",
  recipients: ["guilherme@pm.me", "alertas@exemplo.com"],
};

describe("email address validation", () => {
  test.each(["a@b.co", "first.last+tag@sub.example.com", "A_B@example.com"])("accepts %s", (email) => expect(isValidEmail(email)).toBe(true));
  test.each(["", "a", "a@b", "@b.co", "a@", "a@@b.co", "a b@c.co", "a@b..co", "a@.b.co", "a@b.co.", "a@-b.co", "a@b-.co", "a\n@b.co", "a@b;c.co", "<a@b.co>", ".a@b.co", "a.@b.co", "a..b@c.co", "a@b_c.co", "a@b/c.co", "a@b!c.co", "a@b?c.co", "a@b=c.co", "a@b%c.co", "a@b&c.co", "a@b*c.co", "a@b+c.co", "a@b^c.co", "a@b{c.co", "a@b}c.co", "a@b~c.co", "a@b`c.co", "a@b\u0085c.co", "a\u0085b@c.co", "a@bé.co"])("rejects %j", (email) => expect(isValidEmail(email)).toBe(false));
  test("trims but keeps the typed case", () => {
    expect(normalizeEmail("  Foo@Exemplo.com ")).toBe("Foo@Exemplo.com");
  });
});

describe("email settings", () => {
  test("unconfigured view shows the defaults and no last test", () => {
    const db = tempDb();
    expect(readEmailConfig(db)).toBeNull();
    expect(emailView(db)).toEqual({
      mode: "security", host: "", port: null, security: "starttls", user: "", hasPassword: false,
      senderName: "", senderEmail: "", recipients: [], configured: false, status: "empty", lastTest: null,
    });
  });

  test("saves a valid configuration, trims fields and never returns the password", () => {
    const db = tempDb();
    const now = new Date("2026-12-30T15:00:00Z");
    const r = saveEmailSettings(db, { ...body, mode: "all", host: " smtp.exemplo.com ", senderName: " ", recipients: [" guilherme@pm.me ", "alertas@exemplo.com"] }, now);
    expect(r).toEqual({ ok: true, message: "Configuração salva." });
    const config = readEmailConfig(db)!;
    expect(config).toMatchObject({ mode: "all", host: "smtp.exemplo.com", port: 587, security: "starttls", user: "avisos@exemplo.com", password: "segredo-do-smtp", senderName: "Diun Dashboard", senderEmail: "avisos@exemplo.com", recipients: ["guilherme@pm.me", "alertas@exemplo.com"], notifyFrom: now.getTime() });
    const view = emailView(db);
    expect(view).toMatchObject({ configured: true, status: "active", mode: "all", host: "smtp.exemplo.com", port: 587, hasPassword: true, recipients: ["guilherme@pm.me", "alertas@exemplo.com"], lastTest: null });
    expect(JSON.stringify(view)).not.toContain("segredo-do-smtp");
  });

  test("blank password keeps the saved one; clearing the user disables auth and drops it", () => {
    const db = tempDb();
    saveEmailSettings(db, body, new Date(1000));
    expect(saveEmailSettings(db, { ...body, password: "" }, new Date(2000)).ok).toBe(true);
    expect(readEmailConfig(db)!.password).toBe("segredo-do-smtp");
    expect(saveEmailSettings(db, { ...body, user: "", password: "" }, new Date(3000)).ok).toBe(true);
    expect(readEmailConfig(db)).toMatchObject({ user: "", password: "" });
    expect(emailView(db).hasPassword).toBe(false);
  });

  test("saving without auth works for a local relay and defaults the sender name", () => {
    const db = tempDb();
    const r = saveEmailSettings(db, { ...body, user: "", password: "", senderName: "" });
    expect(r.ok).toBe(true);
    expect(readEmailConfig(db)).toMatchObject({ user: "", password: "", senderName: "Diun Dashboard" });
  });

  test("every save moves notifyFrom forward and clears the old test result", () => {
    const db = tempDb();
    saveEmailSettings(db, body, new Date(1000));
    saveLastTest(db, { ok: false, error: { kind: "auth", title: "x", detail: "y" } });
    expect(emailView(db).status).toBe("error");
    saveEmailSettings(db, body, new Date(5000));
    expect(readEmailConfig(db)!.notifyFrom).toBe(5000);
    expect(readLastTest(db)).toBeNull();
    expect(emailView(db).status).toBe("active");
  });

  test("test result is reflected in the view, and a corrupt stored test is ignored", () => {
    const db = tempDb();
    saveEmailSettings(db, body);
    saveLastTest(db, { ok: true, message: "Teste enviado para 2 destinatários." });
    expect(emailView(db)).toMatchObject({ status: "active", lastTest: { ok: true, message: "Teste enviado para 2 destinatários." } });
    saveLastTest(db, { ok: false, error: { kind: "auth", title: "O servidor recusou a autenticação.", detail: "Confira." } });
    expect(emailView(db)).toMatchObject({ status: "error", lastTest: { ok: false, error: { kind: "auth" } } });
    db.update(setting).set({ value: "{bad" }).where(eq(setting.key, "email_last_test")).run();
    expect(readLastTest(db)).toBeNull();
    expect(emailView(db).status).toBe("active");
  });

  test("corrupt or incomplete stored config is treated as unconfigured and never breaks the page", () => {
    const db = tempDb();
    const stored = (patch: object) => JSON.stringify({ ...body, notifyFrom: 1, ...patch });
    for (const value of [
      "{bad", "{}", stored({ recipients: ["bad"] }), stored({ mode: "nope" }), stored({ host: "https://x" }),
      stored({ user: "u@exemplo.com", password: "" }), stored({ user: "", password: "segredo" }), stored({ security: "ssl" }),
      stored({ port: 70000 }), stored({ senderEmail: "bad" }), stored({ recipients: [] }),
    ]) {
      db.insert(setting).values({ key: "email_config", value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
      expect(readEmailConfig(db)).toBeNull();
      expect(emailView(db).status).toBe("empty");
    }
  });
});

describe("email settings validation", () => {
  const fail = (patch: object) => {
    const r = parseEmailSettings({ ...body, ...patch }, null);
    expect(r.ok).toBe(false);
    return r.ok ? "" : r.message;
  };

  test.each([
    [{ ...body, mode: "everything" }, "Escolha o que deve gerar aviso."],
    [{ ...body, host: "" }, "Informe o servidor SMTP."],
    [{ ...body, host: "https://smtp.exemplo.com" }, "Servidor SMTP inválido."],
    [{ ...body, host: "smtp exemplo.com" }, "Servidor SMTP inválido."],
    [{ ...body, host: 123 }, "Servidor SMTP inválido."],
    [{ ...body, host: ":::" }, "Servidor SMTP inválido."],
    [{ ...body, host: "[]" }, "Servidor SMTP inválido."],
    [{ ...body, host: "[evil]" }, "Servidor SMTP inválido."],
    [{ ...body, host: "a:b" }, "Servidor SMTP inválido."],
    [{ ...body, port: 0 }, "Informe uma porta entre 1 e 65535."],
    [{ ...body, port: 65536 }, "Informe uma porta entre 1 e 65535."],
    [{ ...body, port: 587.5 }, "Informe uma porta entre 1 e 65535."],
    [{ ...body, port: "587" }, "Informe uma porta entre 1 e 65535."],
    [{ ...body, security: "ssl" }, "Escolha a segurança da conexão."],
    [{ ...body, user: 123 }, "Usuário inválido."],
    [{ ...body, user: "a\nb" }, "Usuário inválido."],
    [{ ...body, password: "" }, "Informe a senha do SMTP."],
    [{ ...body, password: "a\nb" }, "Senha do SMTP inválida."],
    [{ ...body, password: 123 }, "Senha do SMTP inválida."],
    [{ ...body, senderName: "a\nb" }, "Nome do remetente inválido."],
    [{ ...body, senderName: "x".repeat(101) }, "Nome do remetente inválido."],
    [{ ...body, senderName: 5 }, "Nome do remetente inválido."],
    [{ ...body, senderEmail: "" }, "Informe o e-mail do remetente."],
    [{ ...body, senderEmail: "nope" }, "Digite um e-mail válido para o remetente."],
    [{ ...body, senderEmail: 5 }, "Digite um e-mail válido para o remetente."],
    [{ ...body, recipients: "a@b.co" }, "Lista de destinatários inválida."],
    [{ ...body, recipients: [] }, "Cadastre ao menos um destinatário."],
    [{ ...body, recipients: ["nope"] }, "Digite um e-mail válido."],
    [{ ...body, recipients: ["a@b.co", 5] }, "Digite um e-mail válido."],
    [{ ...body, recipients: ["a@b.co", "A@B.CO"] }, "Destinatários repetidos."],
    [{ ...body, recipients: Array.from({ length: 21 }, (_, i) => `a${i}@b.co`) }, "Você pode cadastrar até 20 destinatários."],
  ])("rejects %j", (input, message) => {
    expect(fail(input)).toBe(message);
  });

  test("refuses non-object bodies", () => {
    for (const bad of [null, undefined, [], "x", 5]) expect(parseEmailSettings(bad, null)).toEqual({ ok: false, message: "Corpo inválido." });
  });

  test("refuses a user without a password and accepts an explicit one", () => {
    expect(parseEmailSettings({ ...body, password: "" }, null)).toEqual({ ok: false, message: "Informe a senha do SMTP." });
    expect(parseEmailSettings({ ...body, password: "" }, "saved").ok).toBe(true);
    expect(parseEmailSettings({ ...body, password: "new" }, "saved").ok).toBe(true);
  });

  test("accepts hostnames, IPv4 and IPv6 (raw or bracketed), and fails without writing", () => {
    for (const host of ["smtp.exemplo.com", "10.0.0.5", "[::1]", "::1", "mail_internal"]) {
      expect(parseEmailSettings({ ...body, host }, null).ok).toBe(true);
    }
    for (const host of [".", "..", "-bad.com", "bad-.com", "a..b", "a:b", "[]", "[evil]", ":::"]) {
      expect(parseEmailSettings({ ...body, host }, null)).toEqual({ ok: false, message: "Servidor SMTP inválido." });
    }
    const db = tempDb();
    for (const port of [0, 65536, "587", 587.5]) {
      expect(saveEmailSettings(db, { ...body, port }).ok).toBe(false);
    }
    expect(readEmailConfig(db)).toBeNull();
    expect(db.select().from(setting).all()).toEqual([]);
  });

  test("accepts the port and recipient count boundaries and the largest valid password", () => {
    for (const port of [1, 65535]) expect(parseEmailSettings({ ...body, port }, null).ok).toBe(true);
    const twenty = Array.from({ length: 20 }, (_, i) => `user${i}@exemplo.com`);
    expect(parseEmailSettings({ ...body, recipients: twenty }, null).ok).toBe(true);
    expect(parseEmailSettings({ ...body, recipients: [...twenty, "user20@exemplo.com"] }, null).ok).toBe(false);
    expect(parseEmailSettings({ ...body, password: "x".repeat(512) }, null).ok).toBe(true);
    expect(parseEmailSettings({ ...body, password: "x".repeat(513) }, null)).toEqual({ ok: false, message: "Senha do SMTP inválida." });
    const typedButNoUser = parseEmailSettings({ ...body, user: "", password: "digitada" }, null);
    expect(typedButNoUser.ok && typedButNoUser.value).toMatchObject({ user: "", password: "" });
  });
});
