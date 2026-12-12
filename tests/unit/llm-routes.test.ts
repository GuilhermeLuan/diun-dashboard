import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/lib/db";
import { tempDb } from "../helpers/db";

const state = vi.hoisted(() => ({ user: null as { email: string } | null, db: null as unknown, touched: 0 }));
vi.mock("@/server/session", () => ({
  sessionUser: async () => state.user,
  unauthorized: () => Response.json({ error: "unauthorized", message: "Faça login para continuar." }, { status: 401 }),
}));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: () => { state.touched++; return state.db as Db; } }));

const settings = await import("@/app/api/settings/llm/route");
const models = await import("@/app/api/settings/llm/models/route");
const put = (body: unknown) => settings.PUT(new Request("http://x/api/settings/llm", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = { email: "a@b.c" };
  state.db = tempDb();
  state.touched = 0;
  process.env.OLLAMA_BASE_URL = "http://ollama.test:11434/v1";
  process.env.DEEPSEEK_API_KEY = "sk-test";
  vi.unstubAllGlobals();
});

describe("LLM settings routes", () => {
  test("LLM-15 answers 401 without a session and reads, lists and writes nothing", async () => {
    state.user = null;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const responses = [await settings.GET(new Request("http://x")), await put({ primary: { provider: "ollama", model: "q" }, fallback: null }), await models.GET(new Request("http://x?provider=ollama"))];
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(state.touched).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("LLM-14 saves through PUT, answers the message and GET reads it back", async () => {
    const r = await put({ primary: { provider: "ollama", model: "qwen" }, fallback: { provider: "deepseek", model: "deepseek-chat" } });
    expect([r.status, await r.json()]).toEqual([200, { ok: true, message: "Configuração salva." }]);
    expect(await (await settings.GET(new Request("http://x"))).json()).toMatchObject({ primary: { provider: "ollama", model: "qwen" }, fallback: { provider: "deepseek" } });
  });

  test("LLM-17 answers 400 'Escolha um modelo.' and writes nothing", async () => {
    const r = await put({ primary: { provider: "ollama", model: "" }, fallback: null });
    expect([r.status, (await r.json()).message]).toEqual([400, "Escolha um modelo."]);
    expect(await (await settings.GET(new Request("http://x"))).json()).toMatchObject({ primary: { provider: "deepseek" }, fallback: null });
  });

  test("LLM-12 lists the models the provider answers", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: [{ id: "qwen2.5:3b-instruct" }] }));
    const r = await models.GET(new Request("http://x?provider=ollama"));
    expect([r.status, await r.json()]).toEqual([200, { models: ["qwen2.5:3b-instruct"] }]);
  });

  test("LLM-13 answers 502 with the message when the models cannot be listed", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed"); });
    const r = await models.GET(new Request("http://x?provider=ollama"));
    expect([r.status, (await r.json()).message]).toEqual([502, "Não foi possível listar os modelos de Ollama."]);
  });

  test("LLM-12 answers 400 for an unknown provider or one without credential, without calling out", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    delete process.env.OLLAMA_BASE_URL;
    expect((await models.GET(new Request("http://x?provider=ollama"))).status).toBe(400);
    expect((await models.GET(new Request("http://x?provider=nope"))).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("LLM-16 never returns the DeepSeek key", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: [{ id: "deepseek-chat" }] }));
    const bodies = [await (await settings.GET(new Request("http://x"))).text(), await (await models.GET(new Request("http://x?provider=deepseek"))).text(), await (await put({ primary: { provider: "deepseek", model: "m" }, fallback: null })).text()];
    expect(bodies.join("")).not.toContain("sk-test");
  });
});
