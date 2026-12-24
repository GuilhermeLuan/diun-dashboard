import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { candidateFor, type ContainerRow, type EventRow } from "@/lib/candidates";
import { releaseAnalysis, updateEvent, updateRequest } from "@/lib/db";
import { compareVersions, parseVersion, variantOf } from "@/lib/versions";
import { analyzePending, type Fetch } from "@/runner/analyzer";
import { processRequest, type Host, type Settings } from "@/runner/executor";
import type { ContainerInfo } from "@/runner/unit";
import { addContainer, tempDb } from "../helpers/db";

const now = new Date("2026-12-06T15:00:00Z");
const ml = (o: Partial<ContainerRow> = {}): ContainerRow => ({
  name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda", tag: "v3.4.2-cuda",
  tagKind: "fixed", version: "v3.4.2-cuda", digest: "sha256:old", notesRepo: "immich-app/immich", project: "immich_remote_ml", composeService: "immich-machine-learning",
  updatable: true, notUpdatableReason: null, refreshedAt: now, ...o,
});
let id = 0;
const ev = (tag: string): EventRow => ({ id: ++id, receivedAt: now, status: "new", image: `ghcr.io/immich-app/immich-machine-learning:${tag}`, digest: `sha256:${tag}`, supersededBy: null });

describe("tag variant", () => {
  test("[rh] C31: reads a tag as a version plus a listed variant", () => {
    expect(parseVersion("v3.4.2-cuda")).toEqual([3, 4, 2, 0]);
    expect(variantOf("v3.4.2-cuda")).toBe("cuda");
    expect(variantOf("v3.4.2")).toBeNull();
    expect(parseVersion("v3.4.2-beta")).toBeNull();
    expect(parseVersion("v3.4.2-rc1")).toBeNull();
    expect(variantOf("v3.4.2-beta")).toBeNull();
    expect(parseVersion("6.4.4.10685-ls321")).toEqual([6, 4, 4, 10685]);
    expect(compareVersions("v3.5.0-cuda", "v3.4.2-cuda")).toBeGreaterThan(0);
  });

  test("[rh] C32: a candidate has the same variant as the installed tag", () => {
    expect(candidateFor(ml(), [ev("v3.5.0-cuda")], now)?.to).toBe("v3.5.0-cuda");
    expect(candidateFor(ml(), [ev("v3.5.0")], now)).toBeNull();
    const plain = ml({ tag: "v3.4.2", version: "v3.4.2", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2" });
    expect(candidateFor(plain, [ev("v3.5.0-cuda")], now)).toBeNull();
    expect(candidateFor(plain, [ev("v3.5.0")], now)?.to).toBe("v3.5.0");
  });

  test("[rh] C36: the diun labels file carries the -cuda include_tags example", () => {
    const text = readFileSync("deploy/diun/fixed-tag-labels.yml", "utf8");
    expect(text).toContain("diun.include_tags=^v?\\d+\\.\\d+\\.\\d+-cuda$");
    const [labels] = parseAllDocuments(text).map((d) => d.toJS().labels);
    expect(labels).toEqual(["diun.watch_repo=true", "diun.sort_tags=semver", "diun.include_tags=^v?\\d+\\.\\d+\\.\\d+$"]);
    expect(parse(text)).toBeTruthy();
  });
});

describe("tag variant in the runner", () => {
  const github: Fetch = async (url) => {
    if (String(url).includes("api.github.com")) {
      return Response.json([
        { tag_name: "v3.5.0", body: "notes", prerelease: false },
        { tag_name: "v3.4.4", body: "notes", prerelease: false },
        { tag_name: "v3.4.2", body: "old", prerelease: false },
      ]);
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify({ verdict: "safe", keyword: "notes", summary: "ok" }) } }] });
  };

  test("[rh] C35: the analyzer reads the range of a variant row without the variants", async () => {
    const db = tempDb();
    addContainer(db, { name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", project: "immich_remote_ml", tagKind: "fixed", tag: "v3.4.2-cuda", version: "v3.4.2-cuda", versionSource: "tag", notesRepo: "immich-app/immich" });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: "ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", digest: "sha256:x", candidateVersion: "v3.5.0-cuda" }).run();
    await analyzePending(db, github, now);
    const a = db.select().from(releaseAnalysis).get()!;
    expect(a).toMatchObject({ fromVersion: "v3.4.2-cuda", toVersion: "v3.5.0-cuda", verdict: "safe" });
    expect(JSON.parse(a.releases!)).toEqual(["v3.5.0", "v3.4.4"]);
  });

  const settings: Settings = { backupDir: "", backupLimitMb: 2048, healthTimeoutMs: 180_000, stableMs: 20_000, pollMs: 5_000 };
  function runner(target: string | null, eventTag: string) {
    const root = mkdtempSync(join(tmpdir(), "dd-var-"));
    const dir = join(root, "immich-ml");
    mkdirSync(dir);
    const file = join(dir, "docker-compose.yml");
    writeFileSync(file, "services:\n  immich-machine-learning:\n    image: ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda\n");
    const backupDir = join(root, "backups");
    mkdirSync(backupDir);
    const db = tempDb();
    addContainer(db, { name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", project: "immich_remote_ml", tagKind: "fixed", tag: "v3.4.2-cuda", version: "v3.4.2-cuda", notesRepo: "immich-app/immich" });
    db.insert(updateEvent).values({ receivedAt: now, status: "new", image: `ghcr.io/immich-app/immich-machine-learning:${eventTag}`, digest: "sha256:e" }).run();
    const labels = { "com.docker.compose.project": "immich_remote_ml", "com.docker.compose.service": "immich-machine-learning", "com.docker.compose.project.working_dir": dir, "com.docker.compose.project.config_files": file };
    const infos: ContainerInfo[] = [{ id: "a", name: "immich_machine_learning", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda", imageId: "sha256:old", labels, networkMode: "bridge", notesRepo: null, mounts: [] }];
    const log: string[] = [];
    let t = 0;
    const host: Host = {
      listContainers: async () => infos,
      compose: async (_d, _f, args) => { log.push(args.join(" ")); },
      imageId: async (ref) => (ref.endsWith("v3.4.2-cuda") ? "sha256:old" : `sha256:new-${ref}`),
      state: async () => ({ status: "running", restarting: false, health: "healthy" }),
      tag: async () => {}, backup: async () => {}, listFiles: async () => [], remove: async () => {},
      exists: async (p) => { try { readFileSync(p); return true; } catch { return false; } },
      readFile: async (p) => readFileSync(p, "utf8"), writeFile: async (p, t) => writeFileSync(p, t), copyFile: async (a, b) => writeFileSync(b, readFileSync(a)),
      sleep: async (ms) => { t += ms; }, now: () => t,
    };
    const [req] = db.insert(updateRequest).values({ container: "immich_machine_learning", requestedBy: "g@x", status: "running", requestedAt: now, targetVersion: target }).returning().all();
    return { db, host, file, req, log };
  }

  test("[rh] C34: a fixed-tag update ends with the candidate tag, variant included", async () => {
    const r = runner("v3.5.0-cuda", "v3.5.0-cuda");
    await processRequest(r.db, r.host, r.req, settings);
    expect(readFileSync(r.file, "utf8")).toContain("immich-machine-learning:v3.5.0-cuda");
    expect(r.db.select().from(updateRequest).get()).toMatchObject({ outcome: "updated" });
  });

  test("[rh] C33: refuses a target whose variant differs from the installed one", async () => {
    const r = runner("v3.5.0", "v3.5.0");
    const before = readFileSync(r.file, "utf8");
    await processRequest(r.db, r.host, r.req, settings);
    expect(r.db.select().from(updateRequest).get()).toMatchObject({ outcome: "failed" });
    expect(readFileSync(r.file, "utf8")).toBe(before);
    expect(r.log).toEqual([]);
  });
});
