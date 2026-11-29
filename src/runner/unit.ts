import { parseDocument, isMap, isScalar } from "yaml";

export type Mount = { type: "bind" | "volume" | string; source: string; destination: string; name?: string };
export type ContainerInfo = {
  id: string;
  name: string;
  image: string;
  imageId: string;
  labels: Record<string, string>;
  mounts: Mount[];
  networkMode: string;
  notesRepo: string | null;
};

export type Unit = { project: string; dir: string; files: string[]; members: ContainerInfo[]; services: string[]; dependents: string[] };

const label = (c: ContainerInfo, k: string) => c.labels[`com.docker.compose.${k}`] ?? "";

/** Key decision 2: the named container, plus same-project containers with the same notes_repo; network-attached ones restart with it. */
export function resolveUnit(all: ContainerInfo[], name: string): Unit | null {
  const c = all.find((x) => x.name === name);
  if (!c || !label(c, "project.working_dir")) return null;
  const project = label(c, "project");
  const members = all.filter((x) => x.name === name || (label(x, "project") === project && c.notesRepo && x.notesRepo === c.notesRepo));
  const ids = new Set(members.flatMap((m) => [m.id, m.name, label(m, "service")]));
  const dependents = all
    .filter((x) => !members.includes(x) && label(x, "project") === project)
    .filter((x) => { const m = /^(?:service|container):(.+)$/.exec(x.networkMode); return !!m && ids.has(m[1]); })
    .map((x) => label(x, "service"));
  return {
    project,
    dir: label(c, "project.working_dir"),
    files: label(c, "project.config_files").split(",").filter(Boolean),
    members,
    services: members.map((m) => label(m, "service")),
    dependents,
  };
}

/** Named volumes, and bind mounts inside the project directory; media outside it is never archived. */
export function backupSources(unit: Unit): string[] {
  const dir = unit.dir.replace(/\/+$/, "") + "/";
  const out = new Set<string>();
  for (const m of unit.members.flatMap((x) => x.mounts)) {
    if (m.type === "volume" && m.name) out.add(`volume:${m.name}`);
    if (m.type === "bind" && (m.source + "/").startsWith(dir)) out.add(m.source);
  }
  return [...out];
}

export function archiveName(container: string, at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((x) => [x.type, x.value]),
  );
  return `${container}-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}.tar.gz`;
}

/** Archives of `container` beyond the two newest. */
export function archivesToPrune(files: string[], container: string): string[] {
  const re = new RegExp(`^${container.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d{8}-\\d{6}\\.tar\\.gz$`);
  return files.filter((f) => re.test(f)).sort().slice(0, -2);
}

/** Changes only the `image:` tag of `services`; everything else in the file is kept as written. */
export function editComposeTags(text: string, services: string[], tag: string): string {
  const doc = parseDocument(text);
  const svcs = doc.get("services");
  if (!isMap(svcs)) throw new Error("compose file has no services");
  for (const s of services) {
    const node = svcs.get(s, true);
    if (!isMap(node)) continue;
    const img = node.get("image", true);
    if (!isScalar(img) || typeof img.value !== "string") continue;
    if (img.value.includes("${")) throw new Error(`A imagem de ${s} vem de uma variável (${img.value}); ajuste o .env e rode a atualização de novo.`);
    const ref = img.value.split("@")[0];
    const slash = ref.lastIndexOf("/");
    const colon = ref.lastIndexOf(":");
    img.value = (colon > slash ? ref.slice(0, colon) : ref) + ":" + tag;
  }
  return doc.toString();
}
