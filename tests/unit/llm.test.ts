import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { releaseAnalysis, setting, updateEvent, type Db } from "@/lib/db";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { listModels, loadSlots, saveSettings, settingsView } from "@/lib/llm";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-12T15:00:00Z");
const NOTES = "BREAKING: DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME. Update your .env before upgrading.";
const OLLAMA = "http://ollama.test:11434/v1";
const KEYS = ["OLLAMA_BASE_URL", "DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "OPENCODE_API_KEY"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  process.env.OLLAMA_BASE_URL = OLLAMA;
  process.env.DEEPSEEK_API_KEY = "sk-test";
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.OPENCODE_API_KEY;
});
afterEach(() => {
  for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
});

type Call = { url: string; headers: Record<string, string>; model: string; notes: string };
type Behaviour = "ok" | "network" | "timeout" | "http" | "notjson" | "invented";

/** Two services with one pending range each; `behave` decides what each model host does. */
function setup(behave: (url: string) => Behaviour) {
  const calls: Call[] = [];
  const fn: Fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("api.github.com")) {
      const repo = u.includes("immich") ? ["v3.5.0", "v3.4.2"] : ["v2.1.0", "v2.0.0"];
      return Response.json(repo.map((tag_name, i) => ({ tag_name, body: i ? "old" : NOTES, prerelease: false })));
    }
    const sent = JSON.parse(String(init?.body));
    calls.push({ url: u, headers: init?.headers as Record<string, string>, model: sent.model, notes: sent.messages[1].content });
    const b = behave(u);
    if (b === "network") throw new TypeError("fetch failed");
    if (b === "timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    if (b === "http") return new Response("{}", { status: 503 });
    const content = b === "notjson" ? "<think>hmm</think>" : JSON.stringify({ verdict: "breaking", keyword: "renamed", excerpt: b === "invented" ? "all data will be deleted" : "DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME", summary: "Renomeie." });
    return Response.json({ choices: [{ message: { content } }] });
  };
  const db = tempDb();
  for (const [name, repo, tag, notesRepo, to] of [["immich", "ghcr.io/immich-app/immich-server", "v3.4.2", "immich-app/immich", "v3.5.0"], ["paperless", "ghcr.io/paperless-ngx/paperless-ngx", "v2.0.0", "paperless-ngx/paperless-ngx", "v2.1.0"]]) {
    addContainer(db, { name, repo, project: name, tagKind: "fixed", tag, version: tag, versionSource: "tag", notesRepo });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: `${repo}:${to}`, digest: `sha256:${name}`, candidateVersion: to }).run();
  }
  return { db, fn, calls, to: (host: string) => calls.filter((c) => c.url.startsWith(host)) };
}
const save = (db: Db, key: string, provider: string, model: string) => db.insert(setting).values({ key, value: JSON.stringify({ provider, model }) }).run();
const rows = (db: Db) => db.select().from(releaseAnalysis).all();
const DEEPSEEK = "https://api.deepseek.com/chat/completions";
const OLLAMA_URL = `${OLLAMA}/chat/completions`;

describe("LLM slots", () => {
  test("LLM-01 sends only to DeepSeek with DEEPSEEK_MODEL and the Bearer key when nothing is saved", async () => {
    const s = setup(() => "ok");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls.map((c) => c.url)).toEqual([DEEPSEEK, DEEPSEEK]);
    expect(s.calls[0]).toMatchObject({ model: "deepseek-chat", headers: { Authorization: "Bearer sk-test" } });
    process.env.DEEPSEEK_MODEL = "deepseek-reasoner";
    const t = setup(() => "ok");
    await analyzePending(t.db, t.fn, now);
    expect(t.calls[0].model).toBe("deepseek-reasoner");
  });

  test("LLM-01 keeps calling DeepSeek for every service when its only slot fails once", async () => {
    let n = 0;
    const s = setup(() => (n++ === 0 ? "http" : "ok"));
    await analyzePending(s.db, s.fn, now);
    expect(s.calls).toHaveLength(2);
    expect(rows(s.db).map((r) => r.verdict).sort()).toEqual(["breaking", "unknown"]);
  });

  test("LLM-02 sends to the Ollama of OLLAMA_BASE_URL with the saved model and stores it", async () => {
    const s = setup(() => "ok");
    save(s.db, "llm_primary", "ollama", "qwen2.5:3b-instruct");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls.map((c) => [c.url, c.model])).toEqual([[OLLAMA_URL, "qwen2.5:3b-instruct"], [OLLAMA_URL, "qwen2.5:3b-instruct"]]);
    expect(rows(s.db).map((r) => r.model)).toEqual(["qwen2.5:3b-instruct", "qwen2.5:3b-instruct"]);
  });

  test("LLM-03 sends Authorization only to DeepSeek, never to Ollama", async () => {
    const s = setup((u) => (u.startsWith(OLLAMA) ? "network" : "ok"));
    save(s.db, "llm_primary", "ollama", "qwen");
    save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(s.db, s.fn, now);
    expect(s.to(OLLAMA).every((c) => !("Authorization" in c.headers))).toBe(true);
    expect(s.to("https://api.deepseek.com").every((c) => c.headers.Authorization === "Bearer sk-test")).toBe(true);
  });

  test("OpenCode Go gets its own key, a new session per analysis and the saved model", async () => {
    process.env.OPENCODE_API_KEY = "oc-test";
    const s = setup(() => "ok");
    save(s.db, "llm_primary", "opencode", "deepseek-v4.1-flash");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls.map((c) => [c.url, c.model, c.headers.Authorization])).toEqual(Array(2).fill(["https://opencode.ai/inference/go/openai/v1/chat/completions", "deepseek-v4.1-flash", "Bearer oc-test"]));
    const sessions = s.calls.map((c) => c.headers["x-opencode-session"]);
    expect(sessions.every(Boolean)).toBe(true);
    expect(new Set(sessions).size).toBe(2);
  });

  for (const failure of ["network", "timeout", "http", "notjson"] as const) {
    test(`LLM-04 hands the same notes to the fallback when the primary fails (${failure}) and stores the fallback model`, async () => {
      const s = setup((u) => (u.startsWith(OLLAMA) ? failure : "ok"));
      save(s.db, "llm_primary", "ollama", "qwen");
      save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
      await analyzePending(s.db, s.fn, now);
      const [first] = s.to(OLLAMA);
      expect(s.to("https://api.deepseek.com")[0].notes).toBe(first.notes);
      expect(rows(s.db)).toHaveLength(2);
      expect(rows(s.db).every((r) => r.verdict === "breaking" && r.model === "deepseek-chat")).toBe(true);
    });
  }

  test("LLM-05 skips a failed primary for the rest of the round and tries it again next round", async () => {
    const s = setup((u) => (u.startsWith(OLLAMA) ? "network" : "ok"));
    save(s.db, "llm_primary", "ollama", "qwen");
    save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(s.db, s.fn, now);
    expect([s.to(OLLAMA).length, s.to("https://api.deepseek.com").length]).toEqual([1, 2]);
    s.db.delete(releaseAnalysis).run();
    await analyzePending(s.db, s.fn, now);
    expect(s.to(OLLAMA)).toHaveLength(2);
  });

  test("LLM-06 stores fetch_failed when the primary and the fallback fail, or there is no fallback", async () => {
    const both = setup(() => "http");
    save(both.db, "llm_primary", "ollama", "qwen");
    save(both.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(both.db, both.fn, now);
    expect(rows(both.db).map((r) => [r.verdict, r.reason])).toEqual([["unknown", "fetch_failed"], ["unknown", "fetch_failed"]]);
    const alone = setup(() => "http");
    save(alone.db, "llm_primary", "ollama", "qwen");
    await analyzePending(alone.db, alone.fn, now);
    expect(rows(alone.db).map((r) => r.reason)).toEqual(["fetch_failed", "fetch_failed"]);
  });

  test("LLM-07 stores unverified_excerpt and does not call the fallback when the answer invents an excerpt", async () => {
    const s = setup(() => "invented");
    save(s.db, "llm_primary", "ollama", "qwen");
    save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(s.db, s.fn, now);
    expect(s.to("https://api.deepseek.com")).toHaveLength(0);
    expect(rows(s.db).map((r) => [r.verdict, r.reason, r.excerpt])).toEqual([["unknown", "unverified_excerpt", null], ["unknown", "unverified_excerpt", null]]);
  });

  test("LLM-08 skips a saved slot without credential and omits Authorization on the default when the key is empty", async () => {
    delete process.env.OLLAMA_BASE_URL;
    const s = setup(() => "ok");
    save(s.db, "llm_primary", "ollama", "qwen");
    save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls.map((c) => c.url)).toEqual([DEEPSEEK, DEEPSEEK]);
    process.env.DEEPSEEK_API_KEY = "";
    const d = setup(() => "ok");
    await analyzePending(d.db, d.fn, now);
    expect(d.calls[0].url).toBe(DEEPSEEK);
    expect("Authorization" in d.calls[0].headers).toBe(false);
  });

  test("LLM-09 drops the trailing slash of OLLAMA_BASE_URL", async () => {
    process.env.OLLAMA_BASE_URL = `${OLLAMA}/`;
    const s = setup(() => "ok");
    save(s.db, "llm_primary", "ollama", "qwen");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls[0].url).toBe(OLLAMA_URL);
  });

  test("LLM-19 stores fetch_failed without calling anyone when no slot has a credential", async () => {
    delete process.env.OLLAMA_BASE_URL;
    const s = setup(() => "ok");
    save(s.db, "llm_primary", "ollama", "qwen");
    await analyzePending(s.db, s.fn, now);
    expect(s.calls).toEqual([]);
    expect(rows(s.db).map((r) => r.reason)).toEqual(["fetch_failed", "fetch_failed"]);
  });
});

describe("LLM settings", () => {
  const saveBody = (primary: object, fallback: object | null = null) => ({ primary, fallback });

  test("LLM-10 shows what is saved, or DeepSeek with DEEPSEEK_MODEL and no fallback when nothing is", () => {
    const db = tempDb();
    process.env.DEEPSEEK_MODEL = "deepseek-chat";
    expect(settingsView(db)).toMatchObject({ primary: { provider: "deepseek", model: "deepseek-chat" }, fallback: null });
    save(db, "llm_primary", "ollama", "qwen2.5:3b-instruct");
    save(db, "llm_fallback", "deepseek", "deepseek-chat");
    expect(settingsView(db)).toMatchObject({ primary: { provider: "ollama", model: "qwen2.5:3b-instruct", ready: true }, fallback: { provider: "deepseek", model: "deepseek-chat" } });
  });

  test("LLM-11 offers only the providers with a credential, and flags a saved slot that lost its own", () => {
    const db = tempDb();
    expect(settingsView(db).providers).toEqual(["ollama", "deepseek"]);
    delete process.env.OLLAMA_BASE_URL;
    expect(settingsView(db).providers).toEqual(["deepseek"]);
    process.env.DEEPSEEK_API_KEY = "";
    expect(settingsView(db).providers).toEqual([]);
    save(db, "llm_primary", "ollama", "qwen");
    expect(settingsView(db).primary).toMatchObject({ provider: "ollama", model: "qwen", ready: false });
  });

  test("LLM-12 lists the ids of GET /models of each provider, with the key only for DeepSeek", async () => {
    const asked: [string, Record<string, string>][] = [];
    const fn: Fetch = async (url, init) => {
      asked.push([String(url), init?.headers as Record<string, string>]);
      return Response.json({ object: "list", data: [{ id: "a:1" }, { id: "b:2" }] });
    };
    expect(await listModels(fn, "ollama")).toEqual(["a:1", "b:2"]);
    expect(await listModels(fn, "deepseek")).toEqual(["a:1", "b:2"]);
    expect(asked[0][0]).toBe(`${OLLAMA}/models`);
    expect("Authorization" in asked[0][1]).toBe(false);
    expect(asked[1]).toEqual(["https://api.deepseek.com/models", expect.objectContaining({ Authorization: "Bearer sk-test" })]);
  });

  test("OpenCode Go is offered with its key and lists only the chat-completions models", async () => {
    expect(settingsView(tempDb()).providers).not.toContain("opencode");
    process.env.OPENCODE_API_KEY = "oc-test";
    expect(settingsView(tempDb()).providers).toContain("opencode");
    const fn: Fetch = async () => Response.json({ data: [{ id: "deepseek-v4.1-flash", api: { "chat-completions": {} } }, { id: "gpt-6-luna", api: { responses: {} } }] });
    expect(await listModels(fn, "opencode")).toEqual(["deepseek-v4.1-flash"]);
  });

  test("LLM-12 fails when the provider does not answer 2xx", async () => {
    await expect(listModels(async () => new Response("{}", { status: 500 }), "ollama")).rejects.toThrow();
  });

  test("LLM-14 saves both slots, replaces them, and removes the fallback on null", () => {
    const db = tempDb();
    expect(saveSettings(db, saveBody({ provider: "ollama", model: " qwen " }, { provider: "ollama", model: "llama3" }))).toEqual({ ok: true, message: "Configuração salva." });
    expect(settingsView(db)).toMatchObject({ primary: { provider: "ollama", model: "qwen" }, fallback: { provider: "ollama", model: "llama3" } });
    saveSettings(db, saveBody({ provider: "deepseek", model: "deepseek-chat" }));
    expect(settingsView(db)).toMatchObject({ primary: { provider: "deepseek", model: "deepseek-chat" }, fallback: null });
    expect(loadSlots(db)).toEqual([{ provider: "deepseek", model: "deepseek-chat" }]);
  });

  test("LLM-16 never puts the DeepSeek key in what the screen reads", () => {
    const db = tempDb();
    saveSettings(db, saveBody({ provider: "deepseek", model: "m" }));
    expect(JSON.stringify(settingsView(db))).not.toContain("sk-test");
  });

  test("LLM-17 refuses a slot without a model and writes nothing", () => {
    const db = tempDb();
    for (const model of ["", "   ", undefined, "x".repeat(201)]) {
      const r = saveSettings(db, saveBody({ provider: "ollama", model: "ok" }, { provider: "deepseek", model }));
      expect(r.ok).toBe(false);
    }
    expect(saveSettings(db, saveBody({ provider: "ollama", model: "" }))).toEqual({ ok: false, message: "Escolha um modelo." });
    expect(saveSettings(db, { primary: { provider: "nope", model: "x" }, fallback: null }).ok).toBe(false);
    expect(saveSettings(db, null).ok).toBe(false);
    expect(db.select().from(setting).all()).toEqual([]);
  });
});
