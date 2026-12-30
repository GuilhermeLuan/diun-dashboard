import { beforeEach, describe, expect, test, vi } from "vitest";
import { appLog, type Db } from "@/lib/db";
import { tempDb } from "../helpers/db";

const state = vi.hoisted(() => ({
  user: null as { email: string } | null,
  db: null as unknown,
  touched: 0,
  created: [] as unknown[],
  sent: [] as Record<string, unknown>[],
  closed: 0,
  fail: null as unknown,
  transport: { sendMail: async () => undefined, close: () => undefined },
}));
vi.mock("@/server/session", () => ({
  sessionUser: async () => state.user,
  unauthorized: () => Response.json({ error: "unauthorized", message: "Faça login para continuar." }, { status: 401 }),
}));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: () => { state.touched++; return state.db as Db; } }));
vi.mock("nodemailer", () => ({
  createTransport: (options: unknown) => {
    state.created.push(options);
    return {
      sendMail: async (message: Record<string, unknown>) => {
        if (state.fail) throw state.fail;
        state.sent.push(message);
        return { accepted: [message.to] };
      },
      close: () => { state.closed++; },
    };
  },
}));

const route = await import("@/app/api/settings/email/route");
const testRoute = await import("@/app/api/settings/email/test/route");
const req = (method: string, body?: unknown) => new Request("http://x/api/settings/email", { method, body: body === undefined ? undefined : JSON.stringify(body) });
const put = (body: unknown) => route.PUT(req("PUT", body));
const testPost = () => testRoute.POST(req("POST"));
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

beforeEach(() => {
  state.user = { email: "a@b.c" };
  state.db = tempDb();
  state.touched = 0;
  state.created = [];
  state.sent = [];
  state.closed = 0;
  state.fail = null;
});

describe("email settings routes", () => {
  test("answer 401 without a session and neither read nor write", async () => {
    state.user = null;
    const responses = [await route.GET(req("GET")), await put(body), await testPost()];
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(state.touched).toBe(0);
    expect(state.created).toEqual([]);
  });

  test("GET starts unconfigured, PUT validates, saves and returns a safe view", async () => {
    expect(await (await route.GET(req("GET"))).json()).toMatchObject({ configured: false, status: "empty", mode: "security", recipients: [] });
    const bad = await put({ ...body, port: 0 });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid", message: "Informe uma porta entre 1 e 65535." }]);
    const saved = await put(body);
    const savedBody = await saved.json();
    expect(saved.status).toBe(200);
    expect(savedBody).toMatchObject({ ok: true, message: "Configuração salva.", view: { configured: true, status: "active", mode: "security", host: "smtp.exemplo.com", port: 587, security: "starttls", user: "avisos@exemplo.com", hasPassword: true, recipients: ["guilherme@pm.me", "alertas@exemplo.com"] } });
    expect(JSON.stringify(savedBody)).not.toContain("segredo-do-smtp");
    const text = await (await route.GET(req("GET"))).text();
    expect(text).not.toContain("segredo-do-smtp");
    expect(JSON.parse(text).hasPassword).toBe(true);
  });

  test("test route refuses before configuration, then sends one message per recipient and stores success", async () => {
    expect(await (await testPost()).json()).toEqual({ error: "not_configured", message: "Salve a configuração antes de testar." });
    expect(state.created).toEqual([]);
    await put(body);
    const r = await testPost();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, message: "Teste enviado para 2 destinatários.", view: { status: "active", lastTest: { ok: true, message: "Teste enviado para 2 destinatários." } } });
    expect(state.created).toHaveLength(2);
    for (const options of state.created) {
      expect(options).toMatchObject({ host: "smtp.exemplo.com", port: 587, secure: false, requireTLS: true, ignoreTLS: false, auth: { user: "avisos@exemplo.com", pass: "segredo-do-smtp" }, tls: { rejectUnauthorized: true } });
    }
    expect(state.sent).toHaveLength(2);
    expect(state.sent.map((m) => m.to)).toEqual(["guilherme@pm.me", "alertas@exemplo.com"]);
    expect(state.sent[0]).toMatchObject({ from: { name: "Diun Dashboard", address: "avisos@exemplo.com" }, subject: "Teste de envio · Diun Dashboard" });
    expect((state.sent[0].html as string)).not.toContain("alertas@exemplo.com");
    expect(state.closed).toBe(2);
    expect(await (await route.GET(req("GET"))).json()).toMatchObject({ status: "active", lastTest: { ok: true } });
  });

  test("a failed test returns 502, stores the auth banner, logs no password and keeps the view safe", async () => {
    await put(body);
    state.fail = Object.assign(new Error("535 Authentication failed for segredo-do-smtp"), { code: "EAUTH", responseCode: 535 });
    const r = await testPost();
    expect(r.status).toBe(502);
    const json = await r.json();
    expect(json).toMatchObject({ ok: false, error: "test_failed", message: "Falha no teste.", view: { status: "error", lastTest: { ok: false, error: { kind: "auth", title: "O servidor recusou a autenticação." } } } });
    const text = JSON.stringify(json);
    expect(text).not.toContain("segredo-do-smtp");
    expect(text).not.toContain("535 Authentication");
    expect(state.closed).toBe(1);
    const view = await (await route.GET(req("GET"))).json();
    expect(view).toMatchObject({ status: "error", lastTest: { ok: false, error: { kind: "auth", title: "O servidor recusou a autenticação.", detail: "Confira usuário e senha. Em contas com verificação em duas etapas, use uma senha de app." } } });
    const logs = (state.db as Db).select().from(appLog).all();
    expect(logs.some((l) => l.area === "email" && l.level === "error")).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("segredo-do-smtp");
  });

  test("malformed JSON on PUT is answered with 400 and writes nothing", async () => {
    const r = await route.PUT(new Request("http://x/api/settings/email", { method: "PUT", body: "{" }));
    expect([r.status, await r.json()]).toEqual([400, { error: "invalid", message: "Corpo inválido." }]);
    expect(await (await route.GET(req("GET"))).json()).toMatchObject({ configured: false, status: "empty" });
  });

  test("saving again clears the failed test state and update/view remains usable", async () => {
    await put(body);
    state.fail = Object.assign(new Error("auth"), { code: "EAUTH" });
    await testPost();
    expect((await (await route.GET(req("GET"))).json()).status).toBe("error");
    state.fail = null;
    const saved = await put({ ...body, mode: "all" });
    expect((await saved.json()).view).toMatchObject({ status: "active", mode: "all", lastTest: null });
  });

  test("a recipient rejected by the server is classified and kept as the failure state", async () => {
    await put(body);
    state.fail = Object.assign(new Error("550 mailbox unavailable"), { code: "EENVELOPE", responseCode: 550 });
    const r = await testPost();
    expect(r.status).toBe(502);
    expect(await r.json()).toMatchObject({ view: { lastTest: { ok: false, error: { kind: "recipient" } } } });
  });
});
