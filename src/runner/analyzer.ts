import { eq } from "drizzle-orm";
import { container, releaseAnalysis, updateEvent, updateRequest, type Db } from "@/lib/db";
import { buildBoard } from "@/lib/candidates";
import { selectReleases, verifyVerdict, type Release } from "@/lib/analysis";
import { compareVersions, parseVersion } from "@/lib/versions";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const TIMEOUT_MS = 60_000;

const PROMPT = `Você analisa release notes de um app self-hosted antes de uma atualização.
Responda só com JSON: {"verdict": "breaking" | "safe", "excerpt": "<frase copiada literalmente das notas que mostra a breaking change, ou vazio>", "summary": "<2 ou 3 linhas em português sobre o que muda para quem atualiza>"}.
"breaking" quando a atualização exige ação manual (variáveis renomeadas, migração, configuração removida, versão mínima) ou pode quebrar o app. O excerpt deve ser copiado das notas sem nenhuma alteração.`;

async function releasesOf(fetchFn: Fetch, repo: string): Promise<Release[]> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "diun-dashboard" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetchFn(`https://api.github.com/repos/${repo}/releases?per_page=100`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as Release[];
}

async function askModel(fetchFn: Fetch, notes: string): Promise<{ verdict?: unknown; excerpt?: unknown; summary?: unknown }> {
  const res = await fetchFn("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY ?? ""}` },
    body: JSON.stringify({ model: model(), response_format: { type: "json_object" }, messages: [{ role: "system", content: PROMPT }, { role: "user", content: notes }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}`);
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(body.choices[0].message.content);
}

const model = () => process.env.DEEPSEEK_MODEL ?? "deepseek-chat";

/** Analyses every pending candidate's range once; `fetch_failed` rows are retried only with `retryFailed` (AD-003). */
export async function analyzePending(db: Db, fetchFn: Fetch = fetch, now = new Date(), opts: { retryFailed?: boolean } = {}): Promise<number> {
  const board = buildBoard(db.select().from(container).all(), db.select().from(updateEvent).all(), [], db.select().from(updateRequest).all(), now);
  const existing = db.select().from(releaseAnalysis).all();
  let calls = 0;
  for (const row of [...board.pending, ...board.noticeOnly]) {
    const c = row.primary;
    const key = { notesRepo: c.notesRepo, fromVersion: c.version, toVersion: row.candidate.toVersion };
    const prior = existing.find((a) => a.notesRepo === key.notesRepo && a.fromVersion === key.fromVersion && a.toVersion === key.toVersion);
    // fetch_failed waits for the next inventory run (AC 47); the idle tick only analyses new ranges
    // no_range is retried too: it costs one GitHub call and no model call, and the release may appear later
    if (prior && (!["fetch_failed", "no_range"].includes(prior.reason ?? "") || !opts.retryFailed)) continue;
    let result: Partial<typeof releaseAnalysis.$inferInsert>;
    const versionKnown = !!c.version && c.versionSource !== "commit" && !!parseVersion(c.version);
    if (!c.notesRepo) result = { verdict: "unknown", reason: "no_notes_repo" };
    else if (!versionKnown) result = { verdict: "unknown", reason: "no_range" };
    else {
      try {
        const all = await releasesOf(fetchFn, c.notesRepo);
        const picked = selectReleases(all, c.version!, row.candidate.toVersion);
        const newerPre = all.some((r) => r.prerelease && !r.draft && compareVersions(r.tag_name, c.version!) > 0);
        if (!picked.length && newerPre) result = { verdict: "unknown", reason: "prerelease_only", releases: "[]" };
        // no newer release at all: the image was rebuilt around the same app version (LinuxServer's -ls<n>)
        else if (!picked.length) result = { verdict: "safe", reason: null, summary: `Mesma versão do app (${c.version}); só a imagem foi refeita.`, releases: "[]" };
        else {
          const notes = picked.map((r) => `## ${r.tag_name}\n${r.body ?? ""}`).join("\n\n");
          calls++;
          result = { ...verifyVerdict(await askModel(fetchFn, notes), notes), releases: JSON.stringify(picked.map((r) => r.tag_name)), model: model() };
        }
      } catch {
        result = { verdict: "unknown", reason: "fetch_failed" };
      }
    }
    const values = { ...key, verdict: "unknown", reason: null, excerpt: null, summary: null, releases: null, model: null, ...result, analysedAt: now };
    if (prior) db.update(releaseAnalysis).set(values).where(eq(releaseAnalysis.id, prior.id)).run();
    else db.insert(releaseAnalysis).values(values).run();
  }
  return calls;
}
