import { compareVersions, parseVersion } from "./versions";

export type Release = { tag_name: string; body: string | null; prerelease: boolean; draft?: boolean };

export const MAX_RELEASES = 20;
// shortcut: a fixed character limit, not the model's real context; read it per model if a small Ollama context cuts notes under it
export const MAX_NOTES = 100_000;
/** GitHub's page size: a full page may hide older releases. */
export const RELEASES_PAGE = 100;

/** Releases above `from` and up to `to` (no upper bound when `to` is not a version), newest first, at most `max`. */
export function selectReleases(releases: Release[], from: string, to: string, max = MAX_RELEASES): Release[] {
  const upper = parseVersion(to) ? to : null;
  return releases
    .filter((r) => !r.prerelease && !r.draft && parseVersion(r.tag_name))
    .filter((r) => compareVersions(r.tag_name, from) > 0 && (!upper || compareVersions(r.tag_name, upper) <= 0))
    .sort((a, b) => compareVersions(b.tag_name, a.tag_name))
    .slice(0, max);
}

/** The notes the model reads. `complete` is false when part of the range is missing, so "safe" cannot be concluded from them. */
export function rangeNotes(releases: Release[], from: string, to: string): { picked: Release[]; notes: string; complete: boolean } {
  const inRange = selectReleases(releases, from, to, Infinity);
  const picked = inRange.slice(0, MAX_RELEASES);
  const full = picked.map((r) => `## ${r.tag_name}\n${r.body ?? ""}`).join("\n\n");
  const complete =
    inRange.length === picked.length &&
    full.length <= MAX_NOTES &&
    picked.every((r) => r.body?.trim()) &&
    (!parseVersion(to) || picked.some((r) => compareVersions(r.tag_name, to) === 0)) &&
    (releases.length < RELEASES_PAGE || releases.some((r) => compareVersions(r.tag_name, from) <= 0));
  return { picked, notes: full.slice(0, MAX_NOTES), complete };
}

export type Comparison = { status: string; total_commits: number; commits: { commit: { message: string } }[] };

/** The commit messages between two builds, newest first, for a tag that follows a branch (AD-017). `complete` as in `rangeNotes`. */
export function commitNotes(c: Comparison): { notes: string; complete: boolean } {
  const full = c.commits.map((x) => `- ${x.commit.message.trim()}`).reverse().join("\n\n");
  return { notes: full.slice(0, MAX_NOTES), complete: c.commits.length === c.total_commits && full.length <= MAX_NOTES };
}

/** With no newer release: true only when the target is the installed version, or a floating tag whose installed version is a known release. */
export function sameAppVersion(releases: Release[], from: string, to: string): boolean {
  if (parseVersion(to)) return compareVersions(to, from) === 0;
  return releases.some((r) => !r.draft && compareVersions(r.tag_name, from) === 0);
}

export const UNKNOWN_REASON_TEXT: Record<string, string> = {
  no_range: "Versão instalada desconhecida",
  no_notes_repo: "Sem repositório de notas",
  fetch_failed: "Análise falhou, tentaremos de novo",
  unverified_excerpt: "Análise inconclusiva",
  prerelease_only: "Só há pre-releases novas (canal de testes)",
  no_release: "Nenhuma release encontrada para esta versão",
  no_commits: "A tag segue uma branch: as releases não descrevem esta imagem e não deu para comparar os commits",
  risk_term: "As notas citam uma possível quebra",
  incomplete_notes: "Nem todas as notas foram lidas",
};

/** Wording that contradicts a "safe" answer, searched by code so that text in the notes cannot talk the model out of it (AD-015). */
const RISK_TERMS = [
  /(?<!\b(?:no|non|not|without)[\s-]+(?:any\s+|known\s+)?)\bbreaking\b/i,
  /^[\s*-]*[a-z]+(?:\([^)\n]*\))?!:/im, // conventional commit marked as breaking: `feat(api)!:`
  /\baction required\b/i,
  /\bmanual(?:ly)?\s+(?:migrat\w+|steps?|intervention|action)\b/i,
  /\bmigration (?:is )?required\b/i,
  /\bmust (?:be )?(?:updat|migrat|renam|remov|chang)\w+/i,
  /\bbefore (?:you )?(?:upgrad|updat)\w+/i,
  /\bno longer supported\b/i,
  /\b(?:dropped|drops|removed|removes) support\b/i,
  /\b(?:has|have) been (?:renamed|removed)\b/i,
  /\bincompatible\b/i,
];

export function riskTerm(notes: string): string | null {
  for (const re of RISK_TERMS) {
    const found = re.exec(notes)?.[0].trim();
    if (found) return found;
  }
  return null;
}

/** A sentence, not a fragment: a lone "." is a substring of any notes. */
export const MIN_SENTENCE = 20;
const MIN_KEYWORD = 3;
const has = (text: string, part: string) => text.toLowerCase().includes(part.toLowerCase());

/**
 * Decides the verdict from the answer and the notes; the model alone never makes an update "safe" (AD-015).
 * breaking: the excerpt is literally in the notes and holds the keyword.
 * safe: the keyword is in the notes, no excerpt contradicts it, no risk term is in the notes, and all of them were read.
 */
export function verifyVerdict(
  answer: { verdict?: unknown; keyword?: unknown; excerpt?: unknown; summary?: unknown },
  notes: string,
  complete: boolean,
): { verdict: "breaking" | "safe" | "unknown"; reason: string | null; excerpt: string | null; summary: string | null } {
  const summary = typeof answer.summary === "string" ? answer.summary.slice(0, 400) : null;
  const excerpt = typeof answer.excerpt === "string" ? answer.excerpt.trim() : "";
  const keyword = typeof answer.keyword === "string" ? answer.keyword.trim() : "";
  // the row shows the summary instead of the reason, so the warning goes in front of it
  const doubt = (reason: string, warning: string) => ({ verdict: "unknown" as const, reason, excerpt: null, summary: `${warning} ${summary ?? ""}`.trim() });
  if (answer.verdict === "safe" && !excerpt && keyword.length >= MIN_KEYWORD && has(notes, keyword)) {
    const risk = riskTerm(notes);
    if (risk) return doubt("risk_term", `O modelo não viu quebra, mas as notas citam "${risk}". Confira antes de atualizar.`);
    if (!complete) return doubt("incomplete_notes", "Nem todas as notas foram lidas. Confira antes de atualizar.");
    return { verdict: "safe", reason: null, excerpt: null, summary };
  }
  if (answer.verdict === "breaking" && excerpt.length >= MIN_SENTENCE && notes.includes(excerpt) && keyword.length >= MIN_KEYWORD && has(excerpt, keyword)) return { verdict: "breaking", reason: null, excerpt, summary };
  return { verdict: "unknown", reason: "unverified_excerpt", excerpt: null, summary };
}

/** The mark counts only when its sentence is literally in the notes: an invented mark would teach him to ignore the mark. */
export function verifySecurity(answer: { security_excerpt?: unknown }, notes: string): { security: boolean; securityExcerpt: string | null } {
  const sentence = typeof answer.security_excerpt === "string" ? answer.security_excerpt.trim() : "";
  return sentence.length >= MIN_SENTENCE && notes.includes(sentence) ? { security: true, securityExcerpt: sentence } : { security: false, securityExcerpt: null };
}

export const HISTORY_LABELS: Record<string, string> = {
  updated: "Atualizado",
  rolled_back: "Rollback feito",
  reverted: "Revertido",
  rollback_unhealthy: "Precisa de atenção",
  backup_failed: "Backup falhou",
  no_update: "Sem novidade",
  refused: "Recusado",
  failed: "Falhou",
};
