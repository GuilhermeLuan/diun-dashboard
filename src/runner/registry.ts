import type { Fetch } from "./analyzer";

const TIMEOUT_MS = 15_000;
const ACCEPT = ["application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"].join(", ");
const SHA = /^[0-9a-f]{7,40}$/i;

type Manifest = { config?: { digest: string }; manifests?: { digest: string; platform?: { os?: string } }[] };

/** Docker Hub and ghcr.io, where an anonymous token reads a public image; null for any other registry. */
function registryOf(repo: string): { api: string; token: string } | null {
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
 * The commit an image was built from, by its `revision` label, read without pulling the image.
 * Null when the image does not say it or is gone; throws when the registry does not answer.
 */
export async function imageRevision(fetchFn: Fetch, repo: string, digest: string): Promise<string | null> {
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
  const revision = image?.config?.Labels?.["org.opencontainers.image.revision"] ?? "";
  return SHA.test(revision) ? revision : null;
}
