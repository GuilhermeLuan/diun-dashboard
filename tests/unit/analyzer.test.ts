import { describe, expect, test } from "vitest";
import { releaseAnalysis, updateEvent } from "@/lib/db";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-11-29T15:00:00Z");
const notes = "BREAKING: DB_HOSTNAME, DB_USERNAME, DB_PASSWORD and DB_DATABASE_NAME have been renamed to IMMICH_DB_*. Update your .env before upgrading.";

function fakeFetch(opts: { github?: "ok" | "fail" | "timeout"; deepseek?: "fail" | "timeout"; answer?: object } = {}) {
  const calls: string[] = [];
  const fn: Fetch = async (url, init) => {
    calls.push(String(url));
    if (String(url).includes("api.github.com")) {
      if (opts.github === "fail") return new Response("{}", { status: 502 });
      if (opts.github === "timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      return Response.json([
        { tag_name: "v3.5.0", body: notes, prerelease: false },
        { tag_name: "v3.5.0-rc.1", body: "rc", prerelease: true },
        { tag_name: "v3.4.4", body: "fixes", prerelease: false },
        { tag_name: "v3.4.3", body: "fixes", prerelease: false },
        { tag_name: "v3.4.2", body: "old", prerelease: false },
      ]);
    }
    if (opts.deepseek === "fail") return new Response("{}", { status: 503 });
    if (opts.deepseek === "timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const sent = JSON.parse(String(init?.body));
    expect(sent.model).toBe("deepseek-chat");
    expect(sent.messages[1].content).toContain("## v3.5.0");
    expect(sent.messages[1].content).not.toContain("rc");
    return Response.json({ choices: [{ message: { content: JSON.stringify(opts.answer ?? { verdict: "breaking", keyword: "renamed", excerpt: "DB_HOSTNAME, DB_USERNAME, DB_PASSWORD and DB_DATABASE_NAME have been renamed to IMMICH_DB_*", summary: "Renomeie as variáveis DB_*." }) } }] });
  };
  return { fn, calls };
}

function immich(db = tempDb(), o: { notesRepo?: string | null; version?: string | null; versionSource?: string } = {}) {
  addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", tagKind: "fixed", tag: "v3.4.2", notesRepo: "notesRepo" in o ? o.notesRepo : "immich-app/immich", version: "version" in o ? o.version : "v3.4.2", versionSource: o.versionSource ?? "tag" });
  db.insert(updateEvent).values({ receivedAt: now, status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:x", candidateVersion: "v3.5.0" }).run();
  return db;
}

describe("release analyzer", () => {
  test("C42 analyses a range only once", async () => {
    const db = immich();
    const f = fakeFetch();
    expect(await analyzePending(db, f.fn, now)).toBe(1);
    expect(await analyzePending(db, f.fn, now)).toBe(0);
    expect(f.calls.filter((u) => u.includes("deepseek"))).toHaveLength(1);
    const [a] = db.select().from(releaseAnalysis).all();
    expect(a).toMatchObject({ notesRepo: "immich-app/immich", fromVersion: "v3.4.2", toVersion: "v3.5.0", verdict: "breaking", releases: JSON.stringify(["v3.5.0", "v3.4.4", "v3.4.3"]), model: "deepseek-chat" });
  });

  test("C43 rejects an unverified excerpt", async () => {
    const db = immich();
    await analyzePending(db, fakeFetch({ answer: { verdict: "breaking", excerpt: "all data will be deleted", summary: "x" } }).fn, now);
    expect(db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "unknown", reason: "unverified_excerpt", excerpt: null });
  });

  test("C46 skips the model without a range or notes repo", async () => {
    const gluetun = (o: { notesRepo: string | null; version: string | null; versionSource: string | null }) => {
      const db = tempDb();
      addContainer(db, { name: "gluetun", repo: "qmcgaw/gluetun", digest: "sha256:old", ...o });
      db.insert(updateEvent).values({ receivedAt: now, status: "update", image: "docker.io/qmcgaw/gluetun:latest", digest: "sha256:new" }).run();
      return db;
    };
    const cases = [
      [gluetun({ notesRepo: null, version: "v3.40.0", versionSource: "label" }), "no_notes_repo"],
      [gluetun({ notesRepo: "qdm12/gluetun", version: null, versionSource: null }), "no_range"],
      [gluetun({ notesRepo: "qdm12/gluetun", version: "e524bca (2026-11-29)", versionSource: "commit" }), "no_commits"],
    ] as const;
    for (const [db, reason] of cases) {
      const f = fakeFetch();
      expect(await analyzePending(db, f.fn, now)).toBe(0);
      expect(f.calls).toEqual([]);
      expect(db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "unknown", reason });
      // a second run neither calls out nor adds a row
      await analyzePending(db, f.fn, now);
      expect(db.select().from(releaseAnalysis).all()).toHaveLength(1);
    }
  });

  test("C47 stores fetch_failed and retries", async () => {
    for (const failure of [{ github: "fail" }, { github: "timeout" }, { deepseek: "fail" }, { deepseek: "timeout" }] as const) {
      const db = immich();
      await analyzePending(db, fakeFetch(failure).fn, now);
      expect(db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "unknown", reason: "fetch_failed" });
      // the idle tick leaves it alone; the next inventory run retries it
      const idle = fakeFetch();
      expect(await analyzePending(db, idle.fn, now)).toBe(0);
      expect(idle.calls).toEqual([]);
      const f = fakeFetch();
      expect(await analyzePending(db, f.fn, now, { retryFailed: true })).toBe(1);
      expect(db.select().from(releaseAnalysis).all()).toHaveLength(1);
      expect(db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "breaking", reason: null });
    }
  });
});

describe("release analyzer, no new release", () => {
  const sonarr = (releases: { tag_name: string; prerelease: boolean }[]) => {
    const db = tempDb();
    addContainer(db, { name: "sonarr", repo: "lscr.io/linuxserver/sonarr", notesRepo: "Sonarr/Sonarr", version: "4.0.20.3014-ls329", versionSource: "label", digest: "sha256:old" });
    db.insert(updateEvent).values({ receivedAt: now, status: "update", image: "lscr.io/linuxserver/sonarr:latest", digest: "sha256:new" }).run();
    const calls: string[] = [];
    const fn: Fetch = async (url) => { calls.push(String(url)); return Response.json(releases.map((r) => ({ ...r, body: "x" }))); };
    return { db, fn, calls };
  };

  test("C46 skips the model without a range or notes repo", async () => {
    // only a rebuild of the installed app version: safe, no model call
    const a = sonarr([{ tag_name: "v4.0.20.3014", prerelease: false }, { tag_name: "v4.0.19.2900", prerelease: false }]);
    expect(await analyzePending(a.db, a.fn, now)).toBe(0);
    expect(a.calls.some((u) => u.includes("deepseek"))).toBe(false);
    expect(a.db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "safe", reason: null, summary: "Mesma versão do app (4.0.20.3014-ls329); só a imagem foi refeita." });
    // newer builds exist only as pre-releases: unknown, still no model call
    const b = sonarr([{ tag_name: "v5.0.0.3041", prerelease: true }, { tag_name: "v4.0.20.3014", prerelease: false }]);
    expect(await analyzePending(b.db, b.fn, now)).toBe(0);
    expect(b.db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "unknown", reason: "prerelease_only" });
  });
});

describe("analyzer guardrails (AD-015)", () => {
  const run = async (releases: { tag_name: string; body: string }[], reply: object = {}) => {
    const db = immich();
    const sent: string[] = [];
    const fn: Fetch = async (url, init) => {
      if (String(url).includes("api.github.com")) return Response.json(releases.map((r) => ({ ...r, prerelease: false })));
      sent.push(JSON.parse(String(init?.body)).messages[1].content);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ verdict: "safe", keyword: "Bug fixes", excerpt: "", summary: "ok" }) }, ...reply }] });
    };
    await analyzePending(db, fn, now);
    return { row: db.select().from(releaseAnalysis).get()!, sent, db };
  };
  const old = { tag_name: "v3.4.2", body: "old" };

  test("a new version without a release is unknown, asks no model and is retried", async () => {
    const { row, sent, db } = await run([old]);
    expect(row).toMatchObject({ verdict: "unknown", reason: "no_release" });
    expect(sent).toEqual([]);
    expect(await analyzePending(db, fakeFetch().fn, now, { retryFailed: true })).toBe(1);
    expect(db.select().from(releaseAnalysis).get()).toMatchObject({ verdict: "breaking" });
  });

  test("a target whose release is missing is not safe", async () => {
    expect((await run([{ tag_name: "v3.4.9", body: "Bug fixes" }, old])).row).toMatchObject({ verdict: "unknown", reason: "incomplete_notes" });
  });

  test("the notes go between random markers", async () => {
    const releases = [{ tag_name: "v3.5.0", body: "Bug fixes" }, old];
    const [a, b] = [await run(releases), await run(releases)];
    expect(a.row).toMatchObject({ verdict: "safe" });
    expect(a.sent[0]).toMatch(/^<(notas-[0-9a-f-]{36})>\n[\s\S]*Bug fixes\n<\/\1>$/);
    expect(a.sent[0]).not.toBe(b.sent[0]);
  });

  test("a cut or non-object answer is a failed call", async () => {
    const releases = [{ tag_name: "v3.5.0", body: "Bug fixes" }, old];
    expect((await run(releases, { finish_reason: "length" })).row.reason).toBe("fetch_failed");
    expect((await run(releases, { message: { content: "null" } })).row.reason).toBe("fetch_failed");
    expect((await run(releases, { finish_reason: "stop" })).row.verdict).toBe("safe");
  });
});
