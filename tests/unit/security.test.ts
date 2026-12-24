import { describe, expect, test } from "vitest";
import { releaseAnalysis, updateEvent } from "@/lib/db";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-06T15:00:00Z");
const SECURITY = "Fixes CVE-2026-1182: TLS certificate verification could be skipped on reconnect.";
const BREAKING = "Upload location moved to /data/upload; update your volume mapping before upgrading.";

function fakeFetch(answer: object, notes = `${SECURITY}\n${BREAKING}`) {
  const calls: string[] = [];
  const fn: Fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("api.github.com")) return Response.json([{ tag_name: "v1.119.0", body: notes, prerelease: false }, { tag_name: "v1.118.2", body: "old", prerelease: false }]);
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  };
  return { fn, calls, model: () => calls.filter((u) => u.includes("deepseek")).length };
}

function immich() {
  const db = tempDb();
  addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", tagKind: "fixed", tag: "v1.118.2", version: "v1.118.2", versionSource: "tag", notesRepo: "immich-app/immich" });
  db.insert(updateEvent).values({ receivedAt: now, status: "new", image: "ghcr.io/immich-app/immich-server:v1.119.0", digest: "sha256:x", candidateVersion: "v1.119.0" }).run();
  return db;
}
const stored = (db: ReturnType<typeof tempDb>) => db.select().from(releaseAnalysis).get()!;

describe("security mark", () => {
  test("[rh] C1: keeps a security sentence only when it is literally in the notes", async () => {
    const found = immich();
    await analyzePending(found, fakeFetch({ verdict: "safe", summary: "s", security_excerpt: SECURITY }).fn, now);
    expect(stored(found)).toMatchObject({ security: true, securityExcerpt: SECURITY });
    const changed = immich();
    await analyzePending(changed, fakeFetch({ verdict: "safe", summary: "s", security_excerpt: SECURITY.replace("skipped", "ignored") }).fn, now);
    expect(stored(changed)).toMatchObject({ security: false, securityExcerpt: null });
    // a fragment that is in any notes is not a sentence
    const fragment = immich();
    await analyzePending(fragment, fakeFetch({ verdict: "safe", summary: "s", security_excerpt: "." }, `${SECURITY}\n${BREAKING}`).fn, now);
    expect(stored(fragment)).toMatchObject({ security: false, securityExcerpt: null });
    const empty = immich();
    await analyzePending(empty, fakeFetch({ verdict: "safe", summary: "s", security_excerpt: "" }).fn, now);
    expect(stored(empty)).toMatchObject({ security: false, securityExcerpt: null });
  });

  test("[rh] C2: notes read with no security sentence store false", async () => {
    const db = immich();
    await analyzePending(db, fakeFetch({ verdict: "safe", summary: "s" }).fn, now);
    expect(stored(db)).toMatchObject({ security: false, securityExcerpt: null });
  });

  test("[rh] C3: no notes read leaves security null and is not read again for it", async () => {
    const gluetun = (o: object) => {
      const db = tempDb();
      addContainer(db, { name: "gluetun", repo: "qmcgaw/gluetun", digest: "sha256:old", ...o });
      db.insert(updateEvent).values({ receivedAt: now, status: "update", image: "docker.io/qmcgaw/gluetun:latest", digest: "sha256:new" }).run();
      return db;
    };
    const cases = [
      gluetun({ notesRepo: null, version: "v3.40.0", versionSource: "label" }),
      gluetun({ notesRepo: "qdm12/gluetun", version: null, versionSource: null }),
    ];
    for (const db of cases) {
      const f = fakeFetch({ verdict: "safe" });
      await analyzePending(db, f.fn, now);
      await analyzePending(db, f.fn, now);
      expect(stored(db)).toMatchObject({ security: null, securityExcerpt: null });
      expect(f.calls).toEqual([]);
    }
    const failing = immich();
    await analyzePending(failing, async () => new Response("{}", { status: 502 }), now);
    const idle = fakeFetch({ verdict: "safe" });
    await analyzePending(failing, idle.fn, now);
    expect(stored(failing)).toMatchObject({ reason: "fetch_failed", security: null });
    expect(idle.calls).toEqual([]);
  });

  test("[rh] C4: a pending analysis from before is read once more; a set or non-pending one is not", async () => {
    const before = (db: ReturnType<typeof tempDb>, o: { security?: boolean | null; to?: string } = {}) =>
      db.insert(releaseAnalysis).values({ notesRepo: "immich-app/immich", fromVersion: "v1.118.2", toVersion: o.to ?? "v1.119.0", verdict: "safe", summary: "antiga", releases: JSON.stringify(["v1.119.0"]), security: o.security ?? null, analysedAt: now }).run();
    const pending = immich();
    before(pending);
    const f = fakeFetch({ verdict: "safe", summary: "nova", security_excerpt: SECURITY });
    expect(await analyzePending(pending, f.fn, now)).toBe(1);
    expect(stored(pending)).toMatchObject({ security: true, securityExcerpt: SECURITY });
    expect(await analyzePending(pending, f.fn, now)).toBe(0);
    expect(f.model()).toBe(1);

    const set = immich();
    before(set, { security: false });
    const g = fakeFetch({ verdict: "safe", security_excerpt: SECURITY });
    await analyzePending(set, g.fn, now);
    expect(g.calls).toEqual([]);

    const notPending = tempDb();
    before(notPending);
    const h = fakeFetch({ verdict: "safe", security_excerpt: SECURITY });
    await analyzePending(notPending, h.fn, now);
    expect(h.calls).toEqual([]);
    expect(stored(notPending)).toMatchObject({ security: null, summary: "antiga" });
  });

  test("[rh] C4: a failed re-read keeps the stored analysis", async () => {
    const db = immich();
    db.insert(releaseAnalysis).values({ notesRepo: "immich-app/immich", fromVersion: "v1.118.2", toVersion: "v1.119.0", verdict: "breaking", excerpt: "x", summary: "antiga", releases: JSON.stringify(["v1.119.0"]), analysedAt: now }).run();
    await analyzePending(db, async () => new Response("{}", { status: 502 }), now, { retryFailed: true });
    expect(stored(db)).toMatchObject({ verdict: "breaking", summary: "antiga", releases: JSON.stringify(["v1.119.0"]), security: null, reason: null });
  });

  test("[rh] C5: stores the verdict and the security mark independently", async () => {
    const cases: [object, string, boolean][] = [
      [{ verdict: "breaking", keyword: "moved", excerpt: BREAKING, security_excerpt: SECURITY }, "breaking", true],
      [{ verdict: "safe", keyword: "Fixes", security_excerpt: SECURITY }, "safe", true],
      [{ verdict: "safe", keyword: "Fixes" }, "safe", false],
    ];
    for (const [answer, verdict, security] of cases) {
      const db = immich();
      await analyzePending(db, fakeFetch({ summary: "s", ...answer }, verdict === "safe" ? SECURITY : undefined).fn, now);
      expect(stored(db)).toMatchObject({ verdict, security });
    }
  });
});
