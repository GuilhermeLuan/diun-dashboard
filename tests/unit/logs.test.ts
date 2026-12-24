import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { appLog, releaseAnalysis, updateEvent, type Db } from "@/lib/db";
import { listLogs, logEvent, pruneLogs, setLogPrinter } from "@/lib/logs";
import { setting } from "@/lib/db";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-12T15:00:00Z");
const NOTES = "BREAKING: DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME. Update your .env before upgrading.";
const KEYS = ["OLLAMA_BASE_URL", "DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "OPENCODE_API_KEY", "GITHUB_TOKEN"] as const;
const saved: Record<string, string | undefined> = {};
const printed: string[] = [];

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  process.env.OLLAMA_BASE_URL = "http://ollama.test:11434/v1";
  process.env.DEEPSEEK_API_KEY = "sk-test";
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.GITHUB_TOKEN;
  printed.length = 0;
  setLogPrinter((l) => printed.push(l));
});
afterEach(() => {
  for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
  setLogPrinter((l) => { if (process.env.LOG_STDOUT !== "off") console.log(l); });
});

type Behaviour = "ok" | "network" | "http" | "notjson" | "invented";
type World = { github?: "ok" | "403" | "network"; model?: (url: string) => Behaviour; notesRepo?: string | null };

function setup(w: World = {}) {
  const fn: Fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("api.github.com")) {
      if (w.github === "403") return new Response("{}", { status: 403 });
      if (w.github === "network") throw new TypeError("fetch failed");
      const repo = u.includes("immich") ? ["v3.5.0", "v3.4.2"] : ["v2.1.0", "v2.0.0"];
      return Response.json(repo.map((tag_name, i) => ({ tag_name, body: i ? "old" : NOTES, prerelease: false })));
    }
    JSON.parse(String(init?.body));
    const b = (w.model ?? (() => "ok"))(u);
    if (b === "network") throw new TypeError(`fetch failed for ${u} with sk-test`);
    if (b === "http") return new Response("{}", { status: 503 });
    const content = b === "notjson" ? "<think>hmm</think>" : JSON.stringify({ verdict: "breaking", keyword: "renamed", excerpt: b === "invented" ? "all data will be deleted" : "DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME", summary: "Renomeie." });
    return Response.json({ choices: [{ message: { content } }] });
  };
  const db = tempDb();
  for (const [name, repo, tag, notesRepo, to] of [["immich", "ghcr.io/immich-app/immich-server", "v3.4.2", "immich-app/immich", "v3.5.0"], ["paperless", "ghcr.io/paperless-ngx/paperless-ngx", "v2.0.0", "paperless-ngx/paperless-ngx", "v2.1.0"]]) {
    addContainer(db, { name, repo, project: name, tagKind: "fixed", tag, version: tag, versionSource: "tag", notesRepo: w.notesRepo === undefined ? notesRepo : w.notesRepo });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: `${repo}:${to}`, digest: `sha256:${name}`, candidateVersion: to }).run();
  }
  return { db, fn };
}
const save = (db: Db, key: string, provider: string, model: string) => db.insert(setting).values({ key, value: JSON.stringify({ provider, model }) }).run();
const events = (db: Db, area?: string) => db.select().from(appLog).all().filter((e) => !area || e.area === area);
const OLLAMA_URL = "http://ollama.test:11434/v1/chat/completions";

describe("logs of the analysis", () => {
  test("C1 a model call logs service, range, provider, model, address, status and duration; a failure logs the error", async () => {
    const ok = setup();
    save(ok.db, "llm_primary", "ollama", "qwen");
    await analyzePending(ok.db, ok.fn, now);
    const [first] = events(ok.db, "modelo");
    expect(first).toMatchObject({ level: "info", area: "modelo" });
    expect(first.message).toMatch(/^init01\/immich v3\.4\.2→v3\.5\.0 · ollama\/qwen respondeu em \d+ ms$/);
    expect(first.detail).toMatch(new RegExp(`^endereço: ${OLLAMA_URL}\nstatus: 200\nduração: \\d+ ms$`));

    const bad = setup({ model: () => "http" });
    save(bad.db, "llm_primary", "ollama", "qwen");
    await analyzePending(bad.db, bad.fn, now);
    expect(events(bad.db, "modelo")[0]).toMatchObject({ level: "error", message: "init01/immich v3.4.2→v3.5.0 · ollama/qwen falhou: LLM 503" });
    expect(events(bad.db, "modelo")[0].detail).toContain("status: 503");
  });

  test("C1 the logged address carries no user, password or query", async () => {
    process.env.OLLAMA_BASE_URL = "http://bob:hunter2@ollama.test:11434/v1?token=abc";
    const s = setup();
    save(s.db, "llm_primary", "ollama", "qwen");
    await analyzePending(s.db, s.fn, now);
    const text = JSON.stringify(events(s.db)) + printed.join("\n");
    expect(events(s.db, "modelo")[0].detail).toContain("endereço: http://ollama.test:11434/v1");
    expect(text).not.toMatch(/hunter2|bob|token=abc/);
  });

  test("C2 logs the fallback taking over once, and the skipped primary once per round", async () => {
    const s = setup({ model: (u) => (u.startsWith("http://ollama") ? "network" : "ok") });
    save(s.db, "llm_primary", "ollama", "qwen");
    save(s.db, "llm_fallback", "deepseek", "deepseek-chat");
    await analyzePending(s.db, s.fn, now);
    const warns = events(s.db, "modelo").filter((e) => e.level === "warn");
    expect(warns.map((w) => w.message.replace(/ with sk-test|for http\S+ /g, ""))).toEqual([expect.stringMatching(/^init01\/immich v3\.4\.2→v3\.5\.0 · ollama\/qwen falhou: .*; deepseek\/deepseek-chat assumiu$/), "principal pulado nesta rodada: falhou antes e há fallback"]);
  });

  test("C3 a reply that is not JSON logs its first 300 characters", async () => {
    const s = setup({ model: () => "notjson" });
    await analyzePending(s.db, s.fn, now);
    const e = events(s.db, "modelo").find((x) => x.level === "error")!;
    expect(e.message).toContain("a resposta não é JSON");
    expect(e.detail).toContain("resposta: <think>hmm</think>");
  });

  test("C4 a failed release lookup logs the repository and the status or the network error", async () => {
    const a = setup({ github: "403" });
    await analyzePending(a.db, a.fn, now);
    expect(events(a.db, "github")[0]).toMatchObject({ level: "error", message: "init01/immich v3.4.2→v3.5.0 · busca das releases de immich-app/immich falhou: GitHub 403" });
    const b = setup({ github: "network" });
    await analyzePending(b.db, b.fn, now);
    expect(events(b.db, "github")[0].message).toContain("busca das releases de immich-app/immich falhou: fetch failed");
  });

  test("C5 an analysis that does not call the model logs the reason", async () => {
    const s = setup({ notesRepo: null });
    await analyzePending(s.db, s.fn, now);
    const skipped = events(s.db, "analise").filter((e) => e.message.endsWith("analisado sem chamar o modelo"));
    expect(skipped).toHaveLength(2);
    expect(skipped[0]).toMatchObject({ level: "info", detail: "motivo: no_notes_repo" });
  });

  test("C6 a stored analysis logs the verdict, warn for unverified_excerpt and error for fetch_failed", async () => {
    const levels = async (w: World) => {
      const s = setup(w);
      await analyzePending(s.db, s.fn, now);
      return events(s.db, "analise").map((e) => [e.level, e.message]);
    };
    expect((await levels({}))[0]).toEqual(["info", "init01/immich v3.4.2→v3.5.0 · breaking"]);
    expect((await levels({ model: () => "invented" }))[0]).toEqual(["warn", "init01/immich v3.4.2→v3.5.0 · unknown (unverified_excerpt)"]);
    expect((await levels({ github: "403" }))[0]).toEqual(["error", "init01/immich v3.4.2→v3.5.0 · unknown (fetch_failed)"]);
  });

  test("C15 a log that cannot be written or printed leaves the analysis as it is", async () => {
    setLogPrinter(() => { throw new Error("stdout closed"); });
    const s = setup();
    await analyzePending(s.db, s.fn, now);
    expect(s.db.select().from(releaseAnalysis).all().map((a) => a.verdict)).toEqual(["breaking", "breaking"]);
    expect(() => logEvent({ insert: () => { throw new Error("disk full"); } } as unknown as Db, "info", "host", "x")).not.toThrow();
  });
});

describe("log events", () => {
  test("C12 C13 an event has time, level, area, message and detail, and is printed as '<ISO> <LEVEL> <area> <message>'", () => {
    const db = tempDb();
    const at = new Date("2026-12-12T15:00:01.234Z");
    logEvent(db, "warn", "host", "pc-console offline", "sem resposta ao ping", at);
    expect(db.select().from(appLog).get()).toMatchObject({ at, level: "warn", area: "host", message: "pc-console offline", detail: "sem resposta ao ping" });
    expect(printed).toEqual(["2026-12-12T15:00:01.234Z WARN host pc-console offline | sem resposta ao ping"]);
  });

  test("C14 never stores, prints or lists a key, a token, the Ollama user or password, or a Bearer header", () => {
    process.env.DEEPSEEK_API_KEY = "sk-secret-123";
    process.env.OPENCODE_API_KEY = "oc-secret-789";
    process.env.GITHUB_TOKEN = "ghp_tok456";
    process.env.OLLAMA_BASE_URL = "http://bob:hunter2@ollama.test:11434/v1";
    const db = tempDb();
    logEvent(db, "error", "modelo", "falhou com sk-secret-123, oc-secret-789 e ghp_tok456", "Authorization: Bearer abc.def\nurl http://bob:hunter2@ollama.test");
    const text = JSON.stringify(db.select().from(appLog).all()) + printed.join("\n") + JSON.stringify(listLogs(db));
    for (const secret of ["sk-secret-123", "oc-secret-789", "ghp_tok456", "hunter2", "bob", "abc.def"]) expect(text).not.toContain(secret);
    expect(text).toContain("***");
  });

  test("C14 a secret in an error of the model call is taken out of the stored message", async () => {
    const s = setup({ model: () => "network" });
    await analyzePending(s.db, s.fn, now);
    expect(JSON.stringify(events(s.db, "modelo"))).not.toContain("sk-test");
  });

  test("C16 pruneLogs removes events older than 14 days and keeps the rest", () => {
    const db = tempDb();
    const day = 86_400_000;
    logEvent(db, "info", "host", "old", undefined, new Date(now.getTime() - 15 * day));
    logEvent(db, "info", "host", "edge", undefined, new Date(now.getTime() - 13 * day));
    pruneLogs(db, now);
    expect(events(db).map((e) => e.message)).toEqual(["edge"]);
  });

  test("C17 a detail is cut at 2000 characters", () => {
    const db = tempDb();
    logEvent(db, "info", "host", "m", "x".repeat(2500));
    expect(db.select().from(appLog).get()!.detail).toHaveLength(2000);
  });

  test("C18 C19 listLogs gives the 200 newest first, and only the errors when asked", () => {
    const db = tempDb();
    for (let i = 0; i < 205; i++) logEvent(db, i % 5 === 0 ? "error" : "info", "host", `e${i}`, undefined, new Date(now.getTime() + i * 1000));
    const all = listLogs(db);
    expect(all).toHaveLength(200);
    expect([all[0].message, all[199].message]).toEqual(["e204", "e5"]);
    const errors = listLogs(db, true);
    expect(errors.every((e) => e.level === "error")).toBe(true);
    expect(errors.map((e) => e.message).slice(0, 3)).toEqual(["e200", "e195", "e190"]);
    expect(listLogs(tempDb())).toEqual([]);
  });
});
