import { describe, expect, test } from "vitest";
import { MAX_NOTES, commitNotes } from "@/lib/analysis";
import { releaseAnalysis, updateEvent } from "@/lib/db";
import { panelOf } from "@/lib/panel";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { imageRevision } from "@/runner/registry";
import { loadBoard } from "@/server/board";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-26T19:00:00Z");
const DIGEST = `sha256:${"a".repeat(64)}`;
const NEW = "4547f12f1fd7531b0592accff1a476f145644208";
const MESSAGES = ["fix(httpproxy): respond with 407 to wrong credentials", "feat(publicip): add internetdata API"];
const SAFE = { verdict: "safe", keyword: "httpproxy", excerpt: "", summary: "Correções no proxy." };

type Opts = { messages?: string[]; total?: number; status?: string; compare?: number; registry?: number; labels?: Record<string, string>; answer?: object };

function world(o: Opts = {}) {
  const db = tempDb();
  addContainer(db, { name: "gluetun", repo: "qmcgaw/gluetun", digest: "sha256:old", notesRepo: "qdm12/gluetun", version: "0a7ee90 (2026-12-25)", versionSource: "commit" });
  db.insert(updateEvent).values({ receivedAt: now, status: "update", image: "docker.io/qmcgaw/gluetun:latest", digest: DIGEST }).run();
  const calls: string[] = [];
  const sent: string[] = [];
  const messages = o.messages ?? MESSAGES;
  const fn: Fetch = async (url, init) => {
    calls.push(url);
    if (url.startsWith("https://auth.docker.io/")) return Response.json({ token: "t" });
    if (url.startsWith("https://registry-1.docker.io/v2/qmcgaw/gluetun/")) {
      if (o.registry) return new Response("{}", { status: o.registry });
      if (url.endsWith(`/manifests/${DIGEST}`)) return Response.json({ manifests: [{ digest: "sha256:att", platform: { os: "unknown" } }, { digest: "sha256:amd", platform: { os: "linux" } }] });
      if (url.endsWith("/manifests/sha256:amd")) return Response.json({ config: { digest: "sha256:cfg" } });
      if (url.endsWith("/blobs/sha256:cfg")) return Response.json({ config: { Labels: o.labels ?? { "org.opencontainers.image.revision": NEW } } });
    }
    if (url === `https://api.github.com/repos/qdm12/gluetun/compare/0a7ee90...${NEW}`) {
      if (o.compare) return new Response("{}", { status: o.compare });
      return Response.json({ status: o.status ?? "ahead", total_commits: o.total ?? messages.length, commits: messages.map((message) => ({ commit: { message } })) });
    }
    if (url.includes("deepseek")) {
      sent.push(JSON.parse(String(init?.body)).messages[1].content);
      return Response.json({ choices: [{ message: { content: JSON.stringify(o.answer ?? SAFE) } }] });
    }
    throw new Error(`unexpected call: ${url}`);
  };
  const run = async (retryFailed = false) => {
    await analyzePending(db, fn, now, { retryFailed });
    return db.select().from(releaseAnalysis).get()!;
  };
  return { db, calls, sent, fn, run };
}

describe("a container known only by its commit (AD-017)", () => {
  test("the model reads the commits up to the new image's revision, never the releases", async () => {
    const w = world();
    expect(await w.run()).toMatchObject({ verdict: "safe", reason: null, summary: "Correções no proxy.", security: false, releases: '["4547f12"]', model: "deepseek-chat" });
    expect(w.sent[0]).toContain(`- ${MESSAGES[1]}\n\n- ${MESSAGES[0]}`);
    expect(w.calls.some((u) => u.includes("/releases"))).toBe(false);
    const row = loadBoard(w.db, now).board.pending[0];
    expect(row.candidate.to).toBe("4547f12");
    expect(panelOf(row)).toMatchObject({ releasesLabel: "Commits lidos", releases: ["0a7ee90...4547f12"], notesUrl: "https://github.com/qdm12/gluetun/compare/0a7ee90...4547f12" });
  });

  test("the guardrails hold for commit messages", async () => {
    expect(await world({ messages: [...MESSAGES, "feat(settings)!: rename VPN_TYPE"] }).run()).toMatchObject({ verdict: "unknown", reason: "risk_term" });
    expect(await world({ total: 300 }).run()).toMatchObject({ verdict: "unknown", reason: "incomplete_notes" });
    const excerpt = "feat(settings)!: rename VPN_TYPE to VPN_PROTOCOL";
    expect(await world({ messages: [excerpt], answer: { verdict: "breaking", keyword: "rename", excerpt, summary: "s" } }).run()).toMatchObject({ verdict: "breaking", excerpt });
    expect(commitNotes({ status: "ahead", total_commits: 1, commits: [{ commit: { message: "x".repeat(MAX_NOTES) } }] }).complete).toBe(false);
  });

  test("the same commit is only a rebuild", async () => {
    const w = world({ status: "identical", messages: [] });
    expect(await w.run()).toMatchObject({ verdict: "safe", summary: "Mesmo commit (0a7ee90); só a imagem foi refeita." });
    expect(w.sent).toEqual([]);
  });

  test("without a forward range it is no_commits, asks no model and is retried by the inventory", async () => {
    const cases: Opts[] = [{ labels: {} }, { labels: { "org.opencontainers.image.revision": "../../x" } }, { registry: 404 }, { compare: 404 }, { status: "diverged" }, { status: "behind" }];
    for (const o of cases) {
      const w = world(o);
      expect(await w.run()).toMatchObject({ verdict: "unknown", reason: "no_commits" });
      expect(w.sent).toEqual([]);
      const n = w.calls.length;
      await w.run();
      expect(w.calls).toHaveLength(n);
      await w.run(true);
      expect(w.calls.length).toBeGreaterThan(n);
      expect(panelOf(loadBoard(w.db, now).board.pending[0])).toMatchObject({ releases: [], notesUrl: "https://github.com/qdm12/gluetun/commits" });
    }
  });

  test("a registry or GitHub failure is fetch_failed", async () => {
    for (const o of [{ registry: 429 }, { compare: 502 }]) expect(await world(o).run()).toMatchObject({ verdict: "unknown", reason: "fetch_failed" });
  });

  test("a no_range row stored before is analysed by the next inventory", async () => {
    const w = world();
    w.db.insert(releaseAnalysis).values({ notesRepo: "qdm12/gluetun", fromVersion: "0a7ee90 (2026-12-25)", toVersion: `digest:${"a".repeat(12)}`, verdict: "unknown", reason: "no_range", analysedAt: now }).run();
    expect(await w.run(true)).toMatchObject({ verdict: "safe" });
    expect(w.db.select().from(releaseAnalysis).all()).toHaveLength(1);
  });

  test("only public registries it knows are asked", async () => {
    const calls: string[] = [];
    const fn: Fetch = async (url) => { calls.push(url); return new Response("{}", { status: 404 }); };
    expect(await imageRevision(fn, "registry.home.lan:5000/a/b", DIGEST)).toBeNull();
    expect(await imageRevision(fn, "qmcgaw/gluetun", "sha256:short")).toBeNull();
    expect(calls).toEqual([]);
    await imageRevision(fn, "ghcr.io/qdm12/gluetun", DIGEST);
    await imageRevision(fn, "traefik", DIGEST);
    expect(calls).toContain(`https://ghcr.io/v2/qdm12/gluetun/manifests/${DIGEST}`);
    expect(calls).toContain(`https://registry-1.docker.io/v2/library/traefik/manifests/${DIGEST}`);
  });
});
