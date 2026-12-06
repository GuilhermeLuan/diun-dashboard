import { compareVersions, parseVersion } from "./versions";

export type Release = { tag_name: string; body: string | null; prerelease: boolean; draft?: boolean };

export const MAX_RELEASES = 20;

/** Releases above `from` and up to `to` (no upper bound when `to` is not a version), newest first, at most 20. */
export function selectReleases(releases: Release[], from: string, to: string): Release[] {
  const upper = parseVersion(to) ? to : null;
  return releases
    .filter((r) => !r.prerelease && !r.draft && parseVersion(r.tag_name))
    .filter((r) => compareVersions(r.tag_name, from) > 0 && (!upper || compareVersions(r.tag_name, upper) <= 0))
    .sort((a, b) => compareVersions(b.tag_name, a.tag_name))
    .slice(0, MAX_RELEASES);
}

export const UNKNOWN_REASON_TEXT: Record<string, string> = {
  no_range: "Versão instalada desconhecida",
  no_notes_repo: "Sem repositório de notas",
  fetch_failed: "Análise falhou, tentaremos de novo",
  unverified_excerpt: "Análise inconclusiva",
  prerelease_only: "Só há pre-releases novas (canal de testes)",
};

/** The excerpt counts only when it is literally in the notes (Key decision 3). */
export function verifyVerdict(
  answer: { verdict?: unknown; excerpt?: unknown; summary?: unknown },
  notes: string,
): { verdict: "breaking" | "safe" | "unknown"; reason: string | null; excerpt: string | null; summary: string | null } {
  const summary = typeof answer.summary === "string" ? answer.summary.slice(0, 400) : null;
  const excerpt = typeof answer.excerpt === "string" ? answer.excerpt.trim() : "";
  if (answer.verdict === "safe") return { verdict: "safe", reason: null, excerpt: null, summary };
  if (answer.verdict === "breaking" && excerpt && notes.includes(excerpt)) return { verdict: "breaking", reason: null, excerpt, summary };
  return { verdict: "unknown", reason: "unverified_excerpt", excerpt: null, summary };
}

/** A sentence, not a fragment: a lone "." is a substring of any notes. */
export const MIN_SECURITY_SENTENCE = 20;

/** The mark counts only when its sentence is literally in the notes: an invented mark would teach him to ignore the mark. */
export function verifySecurity(answer: { security_excerpt?: unknown }, notes: string): { security: boolean; securityExcerpt: string | null } {
  const sentence = typeof answer.security_excerpt === "string" ? answer.security_excerpt.trim() : "";
  return sentence.length >= MIN_SECURITY_SENTENCE && notes.includes(sentence) ? { security: true, securityExcerpt: sentence } : { security: false, securityExcerpt: null };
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
