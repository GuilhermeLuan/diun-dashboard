import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { appLog, releaseAnalysis, setting, updateEvent, type Db } from "@/lib/db";
import { safeTargets } from "@/lib/candidates";
import { analyzePending, reanalyzeNext, type Fetch } from "@/runner/analyzer";
import { failedRows, loadBoard, nextReanalysis, requestReanalysis } from "@/server/board";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-12T15:00:00Z");
const NOTES = "BREAKING: DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME. Update your .env before upgrading.";
const KEYS = ["OLLAMA_BASE_URL", "DEEPSEEK_API_KEY", "DEEPSEEK_MODEL"] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  process.env.DEEPSEEK_API_KEY = "sk-test";
  delete process.env.DEEPSEEK_MODEL;
});
afterEach(() => {
  for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
});

/** The model answers `verdict` unless `down`; `modelCalls` counts what reached it. */
function world() {
  const w = { down: false, verdict: "safe", modelCalls: 0 };
  const fn: Fetch = async (url) => {
    if (String(url).includes("api.github.com")) {
      const repo = String(url).includes("immich") ? ["v3.5.0", "v3.4.2"] : ["v2.1.0", "v2.0.0"];
      return Response.json(repo.map((tag_name, i) => ({ tag_name, body: i ? "old" : w.verdict === "breaking" ? NOTES : "Bug fixes.", prerelease: false })));
    }
    w.modelCalls++;
    if (w.down) return new Response("{}", { status: 503 });
    const content = w.verdict === "breaking" ? { verdict: "breaking", keyword: "renamed", excerpt: "DB_HOSTNAME has been renamed to IMMICH_DB_HOSTNAME", summary: "x" } : { verdict: "safe", keyword: "Bug fixes", excerpt: "", summary: "ok" };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  };
  return { w, fn };
}

function seed(o: { notice?: boolean } = {}) {
  const db = tempDb();
  for (const [name, repo, tag, notesRepo, to] of [["immich", "ghcr.io/immich-app/immich-server", "v3.4.2", "immich-app/immich", "v3.5.0"], ["paperless", "ghcr.io/paperless-ngx/paperless-ngx", "v2.0.0", "paperless-ngx/paperless-ngx", "v2.1.0"]]) {
    addContainer(db, { name, repo, project: name, tagKind: "fixed", tag, version: tag, versionSource: "tag", notesRepo, ...(o.notice && name === "paperless" ? { updatable: false, notUpdatableReason: "database" } : {}) });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: `${repo}:${to}`, digest: `sha256:${name}`, candidateVersion: to }).run();
  }
  return db;
}
const verdicts = (db: Db) => db.select().from(releaseAnalysis).all().map((a) => [a.toVersion, a.verdict, a.reason ?? null]);
const keyOf = (db: Db, name: string) => [...loadBoard(db, now).board.pending, ...loadBoard(db, now).board.noticeOnly].find((r) => r.containers.includes(name))!.key;

describe("re-analysis", () => {
  test("C22 asking again returns the count, marks the row analysing and logs who asked", async () => {
    const db = seed();
    const { fn } = world();
    await analyzePending(db, fn, now);
    expect(requestReanalysis(db, { container: "immich" }, "ana@x.y", now)).toEqual({ ok: true, requested: 1 });
    expect([...loadBoard(db, now).reanalyzing]).toEqual([keyOf(db, "immich")]);
    expect(db.select().from(appLog).all().map((e) => e.message)).toContain("init01/immich v3.4.2→v3.5.0 · reanálise pedida por ana@x.y");
  });

  test("C23 redoes the range with the current model whatever the old verdict was, and closes the request", async () => {
    const db = seed();
    const { w, fn } = world();
    await analyzePending(db, fn, now);
    expect(verdicts(db)).toEqual([["v3.5.0", "safe", null], ["v2.1.0", "safe", null]]);
    w.verdict = "breaking";
    requestReanalysis(db, { container: "immich" }, "ana@x.y", now);
    expect(await reanalyzeNext(db, fn, now)).toBe(true);
    expect(verdicts(db)).toEqual([["v3.5.0", "breaking", null], ["v2.1.0", "safe", null]]);
    expect(nextReanalysis(db)).toBeNull();
    expect(await reanalyzeNext(db, fn, now)).toBe(false);
  });

  test("C23 one row per turn: two asked rows take two turns", async () => {
    const db = seed();
    const { fn } = world();
    await analyzePending(db, fn, now);
    requestReanalysis(db, { container: "immich" }, "a", now);
    requestReanalysis(db, { container: "paperless" }, "a", now);
    await reanalyzeNext(db, fn, now);
    expect(loadBoard(db, now).reanalyzing.size).toBe(1);
    await reanalyzeNext(db, fn, now);
    expect(loadBoard(db, now).reanalyzing.size).toBe(0);
  });

  test("C24 'Reanalisar falhas' asks for every failed row and only those", async () => {
    const db = seed();
    const { w, fn } = world();
    w.down = true;
    await analyzePending(db, fn, now);
    w.down = false;
    db.update(releaseAnalysis).set({ verdict: "safe", reason: null }).where(eq(releaseAnalysis.toVersion, "v2.1.0")).run();
    expect(failedRows(loadBoard(db, now).board).map((r) => r.primary.name)).toEqual(["immich"]);
    expect(requestReanalysis(db, { failed: true }, "a", now)).toEqual({ ok: true, requested: 1 });
    expect([...loadBoard(db, now).reanalyzing]).toEqual([keyOf(db, "immich")]);
    await reanalyzeNext(db, fn, now);
    expect(failedRows(loadBoard(db, now).board)).toEqual([]);
  });

  test("C23 a row being analysed again is left out of the safe batch", async () => {
    const db = seed();
    const { fn } = world();
    await analyzePending(db, fn, now);
    expect(safeTargets(loadBoard(db, now).board).map((t) => t.container)).toContain("immich");
    requestReanalysis(db, { container: "immich" }, "a", now);
    const { board, reanalyzing } = loadBoard(db, now);
    expect(safeTargets(board, reanalyzing).map((t) => t.container)).toEqual(["paperless"]);
  });

  test("C25 a container with nothing pending creates no request", () => {
    const db = seed();
    expect(requestReanalysis(db, { container: "nope" }, "a", now)).toEqual({ ok: false });
    expect(requestReanalysis(db, { container: "immich", host: "pc-console" }, "a", now)).toEqual({ ok: false });
    expect(db.select().from(setting).all()).toEqual([]);
  });

  test("C26 a second ask while the first is open makes one request and one model call", async () => {
    const db = seed();
    const { w, fn } = world();
    await analyzePending(db, fn, now);
    const before = w.modelCalls;
    requestReanalysis(db, { container: "immich" }, "a", now);
    expect(requestReanalysis(db, { container: "immich" }, "a", now)).toEqual({ ok: true, requested: 1 });
    expect(db.select().from(setting).all()).toHaveLength(1);
    expect(db.select().from(appLog).all().filter((e) => e.message.includes("reanálise pedida"))).toHaveLength(1);
    await reanalyzeNext(db, fn, now);
    await reanalyzeNext(db, fn, now);
    expect(w.modelCalls - before).toBe(1);
  });

  test("C29 a re-analysis that fails stores fetch_failed in place of the old verdict and logs why", async () => {
    const db = seed();
    const { w, fn } = world();
    w.verdict = "breaking";
    await analyzePending(db, fn, now);
    w.down = true;
    requestReanalysis(db, { container: "immich" }, "a", now);
    await reanalyzeNext(db, fn, now);
    expect(verdicts(db)[0]).toEqual(["v3.5.0", "unknown", "fetch_failed"]);
    expect(db.select().from(appLog).all().some((e) => e.level === "error" && e.message.includes("deepseek/deepseek-chat falhou: LLM 503"))).toBe(true);
    expect(nextReanalysis(db)).toBeNull();
  });

  test("C30 a row of 'Só aviso' can be analysed again too", async () => {
    const db = seed({ notice: true });
    const { fn } = world();
    await analyzePending(db, fn, now);
    expect(loadBoard(db, now).board.noticeOnly.map((r) => r.primary.name)).toEqual(["paperless"]);
    expect(requestReanalysis(db, { container: "paperless" }, "a", now)).toEqual({ ok: true, requested: 1 });
    await reanalyzeNext(db, fn, now);
    expect(nextReanalysis(db)).toBeNull();
  });

  test("C22 a request for a row that no longer exists is closed without a call", async () => {
    const db = seed();
    const { w, fn } = world();
    db.insert(setting).values({ key: "reanalyze:ghost", value: "1" }).run();
    await reanalyzeNext(db, fn, now);
    expect(nextReanalysis(db)).toBeNull();
    expect(w.modelCalls).toBe(0);
  });
});
