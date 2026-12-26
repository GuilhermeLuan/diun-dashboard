import type { Fetch } from "./analyzer";

const TIMEOUT_MS = 15_000;
const ACCEPT = ["application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"].join(", ");
const SHA = /^[0-9a-f]{7,40}$/i;

type Manifest = { config?: { digest: string }; manifests?: { digest: string; platform?: { os?: string } }[] };

/** Docker Hub and ghcr.io, where an anonymous token reads a public image; null for any other registry. */
function registryOf(image: string): { api: string; token: string } | null {
  // lscr.io only redirects to ghcr.io
  const repo = image.replace(/^lscr\.io\//, "ghcr.io/");
  if (repo.startsWith("ghcr.io/")) {
    const path = repo.slice("ghcr.io/".length);
    return { api: `https://ghcr.io/v2/${path}`, token: `https://ghcr.io/token?scope=repository:${path}:pull` };
  }
  const [first, ...rest] = repo.split("/");
  if (rest.length && /[.:]|^localhost$/.test(first)) return null;
  const path = rest.length ? repo : `library/${repo}`;
  return { api: `https://registry-1.docker.io/v2/${path}`, token: `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${path}:pull` };
}

/**
 * The labels of an image, read without pulling it. Null when the registry is not one it knows or the image is gone;
 * throws when the registry does not answer.
 */
export async function remoteLabels(fetchFn: Fetch, repo: string, digest: string): Promise<Record<string, string> | null> {
  const registry = registryOf(repo);
  if (!registry || !/^sha256:[0-9a-f]{64}$/.test(digest)) return null;
  const read = async <T>(url: string, headers: Record<string, string> = {}): Promise<T | null> => {
    const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`registro ${res.status}`);
    return (await res.json()) as T;
  };
  const auth = { Authorization: `Bearer ${(await read<{ token: string }>(registry.token))?.token}` };
  const manifest = (d: string) => read<Manifest>(`${registry.api}/manifests/${d}`, { ...auth, Accept: ACCEPT });
  let m = await manifest(digest);
  // every platform of an index is built from the same commit; attestations have the platform "unknown"
  const platform = m?.manifests?.find((x) => x.platform?.os === "linux");
  if (platform) m = await manifest(platform.digest);
  if (!m?.config) return null;
  const image = await read<{ config?: { Labels?: Record<string, string> | null } }>(`${registry.api}/blobs/${m.config.digest}`, auth);
  return image?.config?.Labels ?? {};
}

const VERSION_TAG = /^v?\d+\.\d+(\.\d+)?$/;
const COMMIT_TAG = /^[0-9a-f]{40}$/;

/** The version tag, or else the full commit used as a tag, that points at a ghcr.io digest; null when none does or ghcr.io does not answer. */
export async function digestTag(fetchFn: Fetch, repo: string, digest: string): Promise<string | null> {
  if (!repo.startsWith("ghcr.io/")) return null;
  const { api, token: tokenUrl } = registryOf(repo)!;
  try {
    const { token } = await (await fetchFn(tokenUrl, { signal: AbortSignal.timeout(8000) })).json();
    const headers = { Authorization: `Bearer ${token}` };
    const { tags = [] } = (await (await fetchFn(`${api}/tags/list?n=1000`, { headers, signal: AbortSignal.timeout(10_000) })).json()) as { tags?: string[] };
    // shortcut: only the newest 30 of each kind, one request each; raise it if installs lag further behind
    for (const tag of [VERSION_TAG, COMMIT_TAG].flatMap((re) => tags.filter((t) => re.test(t)).slice(-30).reverse())) {
      const res = await fetchFn(`${api}/manifests/${tag}`, { method: "HEAD", headers: { ...headers, Accept: ACCEPT }, signal: AbortSignal.timeout(8000) });
      if (res.headers.get("docker-content-digest") === digest) return tag;
    }
  } catch {
    return null;
  }
  return null;
}

/** What an image was built from, as a git ref: its `revision` label, or else the tag that names its commit or version. */
export async function imageRevision(fetchFn: Fetch, repo: string, digest: string): Promise<string | null> {
  const labels = await remoteLabels(fetchFn, repo, digest);
  if (!labels) return null;
  const revision = labels["org.opencontainers.image.revision"] ?? "";
  return SHA.test(revision) ? revision : digestTag(fetchFn, repo, digest);
}
