import variantList from "../../config/variants.json";

export const FLOATING_TAGS = new Set(["latest", "develop", "stable", "sts", "main", "master", "nightly", "edge"]);
const DATABASE_MARKERS = ["postgres", "pgvector", "valkey", "redis", "vchord", "couchdb", "ferretdb"];

export type TagKind = "fixed" | "floating" | "local-build";
export type VersionSource = "tag" | "label" | "api" | "package" | "env" | "logs" | "commit" | "digest";
export type NotUpdatableReason = "database" | "local-build" | "self" | "no_compose";

/** `docker.io/library/traefik:latest` -> { repo: "traefik", tag: "latest" }. */
export function splitImage(ref: string): { repo: string; tag: string } {
  const noDigest = ref.split("@")[0];
  const last = noDigest.slice(noDigest.lastIndexOf("/") + 1);
  let repo = noDigest;
  let tag = "latest";
  if (last.includes(":")) {
    const i = noDigest.lastIndexOf(":");
    repo = noDigest.slice(0, i);
    tag = noDigest.slice(i + 1);
  }
  return { repo: normalizeRepo(repo), tag };
}

export function normalizeRepo(repo: string): string {
  return repo.replace(/^docker\.io\//, "").replace(/^library\//, "");
}

export function looksVersioned(tag: string): boolean {
  return !FLOATING_TAGS.has(tag.toLowerCase()) && /\d+\.\d+/.test(tag);
}

export function tagKind(tag: string, hasRegistry: boolean): TagKind {
  if (!hasRegistry) return "local-build";
  return looksVersioned(tag) ? "fixed" : "floating";
}

export type VersionInput = {
  tag: string;
  labels: Record<string, string>;
  labelsIgnored?: boolean;
  probe?: () => Promise<{ version: string; source: VersionSource } | null>;
  digestTag?: () => Promise<string | null>;
  localBuild?: boolean;
};

/** A full commit hash in its usual 7 characters; a version tag as it is. */
export const shortRef = (ref: string) => (/^[0-9a-f]{40}$/i.test(ref) ? ref.slice(0, 7) : ref);

/** Order: tag, image label, container probe, ghcr tag (version or commit) pointing at the installed digest. */
export async function resolveVersion(input: VersionInput): Promise<{ version: string | null; source: VersionSource | null }> {
  if (looksVersioned(input.tag)) return { version: input.tag, source: "tag" };
  if (!input.labelsIgnored) {
    const label = input.labels["org.opencontainers.image.version"] || input.labels["build_version"];
    if (label && !/^(latest|main|develop)$/.test(label)) return { version: label.slice(0, 60), source: "label" };
  }
  if (input.localBuild) return { version: null, source: null };
  const probed = input.probe ? await input.probe() : null;
  if (probed?.version) return probed;
  const fromDigest = input.digestTag ? await input.digestTag() : null;
  // an image published under its commit: known by it, like the gluetun probe (AD-017)
  if (fromDigest && /^[0-9a-f]{40}$/.test(fromDigest)) return { version: shortRef(fromDigest), source: "commit" };
  if (fromDigest) return { version: fromDigest, source: "digest" };
  return { version: null, source: null };
}

/** Image labels are untrusted; only `owner/name` survives. */
export function safeNotesRepo(value: string | undefined | null): string | null {
  const v = (value ?? "").trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/+$/, "");
  if (/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(v) && !v.includes("..")) return v;
  return null;
}

export function notesRepoFor(repo: string, labels: Record<string, string>, upstreams: Record<string, string>): string | null {
  // a ghcr.io/<owner>/<name> image is published from github.com/<owner>/<name>
  const ghcr = /^ghcr\.io\/([^/]+)\/([^/]+)$/.exec(repo);
  return upstreams[repo] ?? safeNotesRepo(labels["org.opencontainers.image.source"]) ?? (ghcr ? safeNotesRepo(`${ghcr[1]}/${ghcr[2]}`) : null);
}

export function updatability(c: {
  repo: string;
  tagKind: TagKind;
  project: string | null;
  projectDir: string | null;
  selfProject: string | null;
}): { updatable: boolean; reason: NotUpdatableReason | null } {
  const r = c.repo.toLowerCase();
  if (DATABASE_MARKERS.some((m) => r.includes(m))) return { updatable: false, reason: "database" };
  if (c.tagKind === "local-build") return { updatable: false, reason: "local-build" };
  if (c.selfProject && c.project === c.selfProject) return { updatable: false, reason: "self" };
  if (!c.projectDir) return { updatable: false, reason: "no_compose" };
  return { updatable: true, reason: null };
}

/** The listed variant a tag ends with (`v3.4.2-cuda` -> `cuda`), or null: `-beta` and `-rc1` stay pre-releases. */
export function variantOf(tag: string): string | null {
  return (variantList as string[]).find((v) => tag.trim().endsWith(`-${v}`)) ?? null;
}

/**
 * Numeric parts of a release version, up to four (`6.4.4.10685`), or null for pre-releases and non-versions.
 * Packaging noise is dropped first: a `release-` prefix (qBittorrent's tags), LinuxServer's `-ls<n>` build
 * suffix, and anything after `_` (`5.3.0_v2.1.2` is qBittorrent plus its libtorrent).
 */
export function parseVersion(v: string): number[] | null {
  const noVariant = v.trim().replace(/^release-/i, "").replace(/-ls\d+$/, "").split("_")[0];
  const variant = variantOf(noVariant);
  const core = variant ? noVariant.slice(0, -(variant.length + 1)) : noVariant;
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(core);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0), Number(m[4] ?? 0)] : null;
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return NaN;
  for (let i = 0; i < 4; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** The leading dot-segments `to` shares with `from`, dot included; the last segment of `to` is never part of it. */
export function sharedPrefix(from: string, to: string): string {
  const a = from.split(".");
  const b = to.split(".");
  let n = 0;
  while (n < b.length - 1 && a[n] === b[n]) n++;
  return b.slice(0, n).map((s) => `${s}.`).join("");
}
