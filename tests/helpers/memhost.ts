import type { ContainerState, Host } from "@/runner/executor";
import type { ContainerInfo } from "@/runner/unit";

export type MemOpts = {
  files?: Record<string, string>;
  /** image ids and refs that exist on the machine */
  images?: string[];
  infos: ContainerInfo[];
  health?: (phase: "new" | "rollback") => ContainerState;
  /** a compose call whose args this returns an error for */
  composeError?: (args: string[]) => string | null;
  /** the image id a ref resolves to after a pull */
  pulled?: (ref: string) => string | null;
};

const healthy: ContainerState = { status: "running", restarting: false, health: "healthy" };

/** A machine whose files, images and Docker live in memory, so a test can see what was done to it and where. */
export function memHost(o: MemOpts) {
  const files = new Map(Object.entries(o.files ?? {}));
  const images = new Set(o.images ?? []);
  const log: string[] = [];
  let t = 0;
  let phase: "new" | "rollback" = "new";
  const host: Host = {
    listContainers: async () => o.infos,
    compose: async (_d, _f, args) => {
      log.push(`compose ${args.join(" ")}`);
      const err = o.composeError?.(args);
      if (err) throw new Error(err);
      if (args.includes("--force-recreate") && !args.includes("sidecar")) phase = "rollback";
    },
    imageId: async (ref) => (o.pulled?.(ref) ?? (images.has(ref) ? ref : null)),
    state: async () => (o.health ?? (() => healthy))(phase),
    tag: async (id, ref) => { log.push(`tag ${id} ${ref}`); },
    backup: async (sources, out, limit) => { log.push(`backup ${sources.join(",")} -> ${out} limit ${limit}`); },
    listFiles: async (dir) => { log.push(`ls ${dir}`); return ["bookorbit-20261101-000000.tar.gz", "bookorbit-20261102-000000.tar.gz", "bookorbit-20261103-000000.tar.gz"]; },
    remove: async (p) => { log.push(`rm ${p}`); },
    exists: async (p) => files.has(p),
    readFile: async (p) => { if (!files.has(p)) throw new Error(`ENOENT ${p}`); return files.get(p)!; },
    writeFile: async (p, text) => { log.push(`write ${p}`); files.set(p, text); },
    copyFile: async (a, b) => { log.push(`copy ${a} ${b}`); files.set(b, files.get(a)!); },
    sleep: async (ms) => { t += ms; },
    now: () => t,
  };
  return { host, files, log, images };
}

/** A host that must never be touched. */
export const untouched = (): Host => new Proxy({} as Host, { get: (_t, k) => { throw new Error(`the wrong host was used: ${String(k)}`); } });
