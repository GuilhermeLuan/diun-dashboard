import { eq } from "drizzle-orm";
import { container, releaseAnalysis, updateEvent, updateRequest, type Db } from "@/lib/db";
import { buildBoard } from "@/lib/candidates";
import { selectReleases, verifySecurity, verifyVerdict, type Release } from "@/lib/analysis";
import { compareVersions, parseVersion } from "@/lib/versions";
import { endpoint, headers, loadSlots, type Slot } from "@/lib/llm";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const TIMEOUT_MS = 60_000;

const PROMPT = `Você analisa release notes de um app self-hosted antes de uma atualização.
Responda só com JSON: {"verdict": "breaking" | "safe", "excerpt": "<frase copiada literalmente das notas que mostra a breaking change, ou vazio>", "summary": "<2 ou 3 linhas em português sobre o que muda para quem atualiza>", "security_excerpt": "<frase copiada literalmente das notas que mostra uma correção de segurança (CVE, vulnerabilidade, falha de segurança), ou vazio>"}.
"breaking" quando a atualização exige ação manual (variáveis renomeadas, migração, configuração removida, versão mínima) ou pode quebrar o app. O excerpt e o security_excerpt devem ser copiados das notas sem nenhuma alteração. O veredito e a correção de segurança são independentes.`;

async function releasesOf(fetchFn: Fetch, repo: string): Promise<Release[]> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "diun-dashboard" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetchFn(`https://api.github.com/repos/${repo}/releases?per_page=100`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as Release[];
}

type Answer = { verdict?: unknown; excerpt?: unknown; summary?: unknown; security_excerpt?: unknown };

async function askModel(fetchFn: Fetch, notes: string, slot: Slot): Promise<Answer> {
  const res = await fetchFn(endpoint(slot.provider, "/chat/completions"), {
    method: "POST",
    headers: headers(slot.provider),
    body: JSON.stringify({ model: slot.model, response_format: { type: "json_object" }, messages: [{ role: "system", content: PROMPT }, { role: "user", content: notes }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(body.choices[0].message.content);
}

/** Tries the slots in order; a slot that throws (network, timeout, HTTP, bad JSON) hands over to the next. A bad excerpt is not a throw, so it never reaches the fallback. */
function asker(fetchFn: Fetch, slots: Slot[]) {
  let primaryDown = false; // per round: a down primary is not retried for every service, only when a fallback exists
  return async (notes: string): Promise<{ answer: Answer; slot: Slot }> => {
    if (!slots.length) throw new Error("LLM no slot");
    let failure: unknown;
    for (const [i, slot] of slots.entries()) {
      const hasNext = i < slots.length - 1;
      if (i === 0 && hasNext && primaryDown) continue;
      try {
        return { answer: await askModel(fetchFn, notes, slot), slot };
      } catch (e) {
        failure = e;
        if (i === 0 && hasNext) primaryDown = true;
      }
    }
    throw failure;
  };
}

/** Analyses every pending candidate's range once; `fetch_failed` rows are retried only with `retryFailed` (AD-003). */
export async function analyzePending(db: Db, fetchFn: Fetch = fetch, now = new Date(), opts: { retryFailed?: boolean } = {}): Promise<number> {
  const board = buildBoard(db.select().from(container).all(), db.select().from(updateEvent).all(), [], db.select().from(updateRequest).all(), now);
  const existing = db.select().from(releaseAnalysis).all();
  const ask = asker(fetchFn, loadSlots(db));
  let calls = 0;
  for (const row of [...board.pending, ...board.noticeOnly]) {
    const c = row.primary;
    const key = { notesRepo: c.notesRepo, fromVersion: c.version, toVersion: row.candidate.toVersion };
    const prior = existing.find((a) => a.notesRepo === key.notesRepo && a.fromVersion === key.fromVersion && a.toVersion === key.toVersion);
    // fetch_failed waits for the next inventory run (AC 47); the idle tick only analyses new ranges
    // no_range is retried too: it costs one GitHub call and no model call, and the release may appear later
    // an analysis from before the security mark existed is read once more, but only if its notes were read (releases)
    const reread = !!prior && prior.security == null && !!prior.releases && prior.releases !== "[]";
    if (prior && !reread && (!["fetch_failed", "no_range"].includes(prior.reason ?? "") || !opts.retryFailed)) continue;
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
          const { answer, slot } = await ask(notes);
          result = { ...verifyVerdict(answer, notes), ...verifySecurity(answer, notes), releases: JSON.stringify(picked.map((r) => r.tag_name)), model: slot.model };
        }
      } catch {
        result = { verdict: "unknown", reason: "fetch_failed" };
      }
    }
    // a failed re-read of an analysis that exists keeps it: it was only asked again for the security mark
    if (reread && result.reason === "fetch_failed") continue;
    const values = { ...key, verdict: "unknown", reason: null, excerpt: null, summary: null, security: null, securityExcerpt: null, releases: null, model: null, ...result, analysedAt: now };
    if (prior) db.update(releaseAnalysis).set(values).where(eq(releaseAnalysis.id, prior.id)).run();
    else db.insert(releaseAnalysis).values(values).run();
  }
  return calls;
}
