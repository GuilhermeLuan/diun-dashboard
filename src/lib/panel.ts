import { UNKNOWN_REASON_TEXT } from "./analysis";
import { commitOf, type AnalysisRow, type UnitRow } from "./candidates";

export type PanelView = {
  text: string;
  /** the text says there is no summary: shown muted */
  muted: boolean;
  securityExcerpt: string | null;
  breakingExcerpt: string | null;
  /** what was read: release tags, or one commit range */
  releases: string[];
  releasesLabel: string;
  noneLabel: string;
  notesUrl: string | null;
};

const PRERELEASE_TEXT = "Sem resumo: nenhuma release estável nova foi lida. As novidades são só pre-releases, que a análise ignora. Abra as notas no GitHub antes de atualizar.";

/** What the notes panel says for an analysis; it renders what the analysis already holds and asks nothing new (Key decision 8). */
export function panelText(a: AnalysisRow | null): { text: string; muted: boolean } {
  if (!a) return { text: "Analisando as release notes…", muted: true };
  if (a.summary) return { text: a.summary, muted: false };
  if (a.reason === "prerelease_only") return { text: PRERELEASE_TEXT, muted: true };
  if (a.reason) return { text: `Sem resumo: ${UNKNOWN_REASON_TEXT[a.reason] ?? a.reason}.`, muted: true };
  return { text: "Sem resumo para esta análise.", muted: true };
}

export function panelOf(r: UnitRow): PanelView {
  const a = r.analysis;
  const read = a?.releases ? (JSON.parse(a.releases) as string[]) : [];
  const repo = r.primary.notesRepo ? `https://github.com/${r.primary.notesRepo}` : null;
  // a commit analysis stores the new commit; the releases page does not describe such an image (AD-017)
  const byCommit = r.primary.versionSource === "commit";
  const range = byCommit && read.length ? `${commitOf(r.primary.version ?? "")}...${read[0]}` : null;
  return {
    ...panelText(a),
    securityExcerpt: a?.security ? (a.securityExcerpt ?? null) : null,
    breakingExcerpt: a?.verdict === "breaking" ? (a.excerpt ?? null) : null,
    releases: range ? [range] : read,
    releasesLabel: byCommit ? "Commits lidos" : "Releases lidas",
    noneLabel: byCommit ? "nenhum" : "nenhuma",
    notesUrl: repo && (range ? `${repo}/compare/${range}` : `${repo}/${byCommit ? "commits" : "releases"}`),
  };
}
