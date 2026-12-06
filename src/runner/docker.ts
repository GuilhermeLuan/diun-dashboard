import { execFile } from "node:child_process";
import { copyFile, readFile, readdir, rm, writeFile, access } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { promisify } from "node:util";
import type { VersionSource } from "@/lib/versions";
import type { ContainerState, Host } from "./executor";
import type { InventoryReader, RawContainer } from "./inventory";
import type { ContainerInfo, Unit } from "./unit";

const run = promisify(execFile);
const HELPER = "alpine:3.20";

export type ExecOpts = { cwd?: string; timeout?: number; merge?: boolean };

/** Where a host's commands and files live: the local machine or another one reached over SSH (AD-010). */
export interface Runner {
  exec(cmd: string, args: string[], opts?: ExecOpts): Promise<string>;
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  list(dir: string): Promise<string[]>;
  remove(path: string): Promise<void>;
}

export function failure(cmd: string, args: string[], e: unknown): Error {
  const err = e as { stderr?: string; stdout?: string; message: string };
  return new Error(`${[cmd, ...args.slice(0, 3)].join(" ")}: ${(err.stderr || err.stdout || err.message).trim().slice(-300)}`);
}

export const localRunner: Runner = {
  async exec(cmd, args, opts = {}) {
    try {
      const { stdout, stderr } = await run(cmd, args, { cwd: opts.cwd, timeout: opts.timeout ?? 900_000, maxBuffer: 64 * 1024 * 1024 });
      return (opts.merge ? `${stdout}${stderr}` : stdout).trim();
    } catch (e) {
      throw failure(cmd, args, e);
    }
  },
  exists: (p) => access(p).then(() => true, () => false),
  read: (p) => readFile(p, "utf8"),
  write: (p, text) => writeFile(p, text),
  copy: (a, b) => copyFile(a, b),
  list: (d) => readdir(d).catch(() => []),
  remove: (p) => rm(p, { force: true }),
};

type Inspect = {
  Id: string; Name: string; Image: string; HostConfig: { NetworkMode: string };
  Config: { Image: string; Labels: Record<string, string> | null; Env: string[] | null };
  Mounts: { Type: string; Source: string; Destination: string; Name?: string }[];
  State: { Status: string; Restarting: boolean; Health?: { Status: string } };
};

async function inspectAll(r: Runner): Promise<Inspect[]> {
  const sh = r.exec;
  const ids = (await sh("docker", ["ps", "-q"])).split(/\s+/).filter(Boolean);
  return ids.length ? (JSON.parse(await sh("docker", ["inspect", ...ids])) as Inspect[]) : [];
}

/** argv of the throwaway container that archives `sources` into `outFile`, readable by its owner only. */
export function backupArgs(sources: string[], outFile: string): { measure: string[]; archive: string[] } {
  const mounts = sources.flatMap((s, i) => ["-v", s.startsWith("volume:") ? `${s.slice(7)}:/in/v${i}:ro` : `${s}:/in/p${i}:ro`]);
  const base = ["run", "--rm", "--network", "none", ...mounts];
  return {
    measure: [...base, HELPER, "du", "-sm", "/in"],
    archive: [...base, "-v", `${dirname(outFile)}:/out`, HELPER, "sh", "-c", 'tar czf "/out/$0" -C / in && chown 1000:100 "/out/$0" && chmod 600 "/out/$0"', basename(outFile)],
  };
}

/** The refusal for a backup over the limit (AC 35), or null when it fits. */
export function backupSizeError(sizeMb: number, limitMb: number): string | null {
  const gb = (mb: number) => `${Number((mb / 1024).toFixed(1))} GB`;
  return sizeMb > limitMb ? `Backup de ${gb(sizeMb)} passa do limite de ${gb(limitMb)}; nada mudou.` : null;
}

/** The runner's actions on one machine; every Docker, compose, file and backup effect goes through `r` (Key decision 3 of remote-host). */
export function makeHost(r: Runner): Host {
  const sh = r.exec;
  return {
    async listContainers(): Promise<ContainerInfo[]> {
      return (await inspectAll(r)).map((c) => ({
        id: c.Id, name: c.Name.replace(/^\//, ""), image: c.Config.Image, imageId: c.Image, labels: c.Config.Labels ?? {},
        networkMode: c.HostConfig.NetworkMode, notesRepo: null,
        mounts: c.Mounts.map((m) => ({ type: m.Type, source: m.Source, destination: m.Destination, name: m.Name })),
      }));
    },
    async compose(dir, files, args) {
      await sh("docker", ["compose", ...files.flatMap((f) => ["-f", f]), ...args], { cwd: dir });
    },
    async imageId(ref) {
      // only "no such image" is null: a host that does not answer must not read as an image that is gone
      return (await sh("docker", ["image", "inspect", "--format", "{{.Id}}", ref]).catch((e: Error) => {
        if (/no such image|no such object/i.test(e.message)) return "";
        throw e;
      })) || null;
    },
    async state(unit: Unit, name: string): Promise<ContainerState | null> {
      const out = await sh("docker", ["inspect", name]).catch(() => "");
      if (!out) return null;
      const s = (JSON.parse(out) as Inspect[])[0].State;
      return { status: s.Status, restarting: s.Restarting, health: s.Health?.Status ?? null };
    },
    async tag(imageId, ref) {
      await sh("docker", ["tag", imageId, ref]);
    },
    async backup(sources, outFile, limitMb) {
      const { measure, archive } = backupArgs(sources, outFile);
      const size = Number((await sh("docker", measure)).split(/\s+/)[0]);
      const tooBig = backupSizeError(size, limitMb);
      if (tooBig) throw new Error(tooBig);
      await sh("docker", archive);
    },
    listFiles: (dir) => r.list(dir),
    remove: (p) => r.remove(p),
    exists: (p) => r.exists(p),
    readFile: (p) => r.read(p),
    writeFile: (p, text) => r.write(p, text),
    copyFile: (a, b) => r.copy(a, b),
    sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    now: () => Date.now(),
  };
}

export const dockerHost: Host = makeHost(localRunner);

export function makeReader(r: Runner): InventoryReader {
  const sh = r.exec;
  const logsOf = (name: string) => sh("docker", ["logs", name], { merge: true }).catch(() => "");
  return {
    async running(): Promise<RawContainer[]> {
      const all = await inspectAll(r);
      const images = new Map<string, { Config: { Labels: Record<string, string> | null }; RepoDigests: string[] }>();
      for (const id of new Set(all.map((c) => c.Image))) images.set(id, JSON.parse(await sh("docker", ["image", "inspect", id]))[0]);
      return all.map((c) => ({
        id: c.Id, name: c.Name.replace(/^\//, ""), image: c.Config.Image, imageId: c.Image, labels: c.Config.Labels ?? {},
        env: Object.fromEntries((c.Config.Env ?? []).map((e) => [e.slice(0, e.indexOf("=")), e.slice(e.indexOf("=") + 1)])),
        imageLabels: images.get(c.Image)?.Config.Labels ?? {}, repoDigests: images.get(c.Image)?.RepoDigests ?? [],
      }));
    },
    // Version sources for images that carry no usable label (homelab-guardian's probes).
    async probe(c): Promise<{ version: string; source: VersionSource } | null> {
      try {
        if (c.name.startsWith("couchdb")) {
          const v = JSON.parse(await sh("docker", ["exec", c.name, "curl", "-s", "-m3", "localhost:5984"])).version;
          return v ? { version: v, source: "api" } : null;
        }
        if (c.name.startsWith("uptime-kuma")) {
          const v = await sh("docker", ["exec", c.name, "node", "-p", "require('/app/package.json').version"]);
          return v ? { version: v, source: "package" } : null;
        }
        if (c.env.APP_VERSION) return { version: c.env.APP_VERSION, source: "env" };
        if (c.name === "backrest") {
          const m = [...(await logsOf(c.name)).matchAll(/backrest starting\s+\{"version": "([^"]+)"/g)].at(-1);
          return m ? { version: m[1], source: "logs" } : null;
        }
        if (c.name === "gluetun") {
          const m = [...(await logsOf(c.name)).matchAll(/built on (\S+) \(commit (\w+)\)/g)].at(-1);
          return m ? { version: `${m[2]} (${m[1].slice(0, 10)})`, source: "commit" } : null;
        }
      } catch {
        return null;
      }
      return null;
    },
    digestTag: ghcrDigestTag,
  };
}

async function ghcrDigestTag(repo: string, digest: string): Promise<string | null> {
  if (!repo.startsWith("ghcr.io/")) return null;
  const path = repo.slice("ghcr.io/".length);
  try {
    const { token } = await (await fetch(`https://ghcr.io/token?scope=repository:${path}:pull`, { signal: AbortSignal.timeout(8000) })).json();
    const headers = { Authorization: `Bearer ${token}` };
    const { tags = [] } = await (await fetch(`https://ghcr.io/v2/${path}/tags/list?n=1000`, { headers, signal: AbortSignal.timeout(10_000) })).json();
    const accept = ["application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"].join(", ");
    for (const tag of (tags as string[]).filter((t) => /^v?\d+\.\d+(\.\d+)?$/.test(t)).slice(-30).reverse()) {
      const res = await fetch(`https://ghcr.io/v2/${path}/manifests/${tag}`, { method: "HEAD", headers: { ...headers, Accept: accept }, signal: AbortSignal.timeout(8000) });
      if (res.headers.get("docker-content-digest") === digest) return tag;
    }
  } catch {
    return null;
  }
  return null;
}

export const dockerReader: InventoryReader = makeReader(localRunner);
