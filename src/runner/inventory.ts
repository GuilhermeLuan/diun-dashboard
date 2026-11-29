import { container, type Db } from "@/lib/db";
import { notesRepoFor, resolveVersion, splitImage, tagKind, updatability, type VersionSource } from "@/lib/versions";

export type RawContainer = {
  id: string; name: string; image: string; imageId: string; labels: Record<string, string>;
  env: Record<string, string>; imageLabels: Record<string, string>; repoDigests: string[];
};

export interface InventoryReader {
  running(): Promise<RawContainer[]>;
  probe(c: RawContainer): Promise<{ version: string; source: VersionSource } | null>;
  digestTag(repo: string, digest: string): Promise<string | null>;
}

// Its version label is the nginx base image (homelab-guardian).
const IGNORED_LABELS = new Set(["ghcr.io/alam00000/bentopdf"]);

export async function runInventory(db: Db, reader: InventoryReader, opts: { upstreams: Record<string, string>; selfProject: string | null }, now = new Date()): Promise<number> {
  const rows: (typeof container.$inferInsert)[] = [];
  const digestCache = new Map<string, Promise<string | null>>();
  for (const c of await reader.running()) {
    const { repo, tag } = splitImage(c.image);
    const digest = c.repoDigests.map((d) => d.split("@")[1]).find(Boolean) ?? null;
    const hasRegistry = !!digest;
    const kind = tagKind(tag, hasRegistry);
    const v = await resolveVersion({
      tag,
      labels: c.imageLabels,
      labelsIgnored: IGNORED_LABELS.has(repo),
      localBuild: kind === "local-build",
      probe: () => reader.probe(c),
      digestTag: () => {
        if (!digest) return Promise.resolve(null);
        const k = `${repo}@${digest}`;
        if (!digestCache.has(k)) digestCache.set(k, reader.digestTag(repo, digest));
        return digestCache.get(k)!;
      },
    });
    const project = c.labels["com.docker.compose.project"] ?? null;
    const projectDir = c.labels["com.docker.compose.project.working_dir"] ?? null;
    const u = updatability({ repo, tagKind: kind, project, projectDir, selfProject: opts.selfProject });
    rows.push({
      name: c.name, image: c.image, repo, tag, tagKind: kind, version: v.version, versionSource: v.source, digest,
      notesRepo: notesRepoFor(repo, c.imageLabels, opts.upstreams), project, composeService: c.labels["com.docker.compose.service"] ?? null,
      projectDir, updatable: u.updatable, notUpdatableReason: u.reason, refreshedAt: now,
    });
  }
  db.transaction((tx) => {
    tx.delete(container).run();
    if (rows.length) tx.insert(container).values(rows).run();
  });
  return rows.length;
}
