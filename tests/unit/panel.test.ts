import { describe, expect, test } from "vitest";
import { buildBoard, type AnalysisRow, type ContainerRow, type EventRow } from "@/lib/candidates";
import { panelOf } from "@/lib/panel";

const now = new Date("2026-12-06T15:00:00Z");
const sonarr: ContainerRow = { name: "sonarr", repo: "lscr.io/linuxserver/sonarr", image: "lscr.io/linuxserver/sonarr:latest", tag: "latest", tagKind: "floating", version: "4.0.20.3014-ls7", digest: "sha256:old", notesRepo: "Sonarr/Sonarr", project: "arr-stack", composeService: "sonarr", updatable: true, notUpdatableReason: null, refreshedAt: now };
const event: EventRow = { id: 1, receivedAt: now, status: "update", image: "lscr.io/linuxserver/sonarr:latest", digest: "sha256:new", supersededBy: null };
const analysis = (o: Partial<AnalysisRow>): AnalysisRow => ({ id: 1, notesRepo: "Sonarr/Sonarr", fromVersion: "4.0.20.3014-ls7", toVersion: "digest:new", verdict: "unknown", reason: null, excerpt: null, summary: null, releases: null, ...o });
const panel = (o: Partial<AnalysisRow> | null, c = sonarr) => panelOf(buildBoard([c], [event], o ? [analysis(o)] : [], [], now).pending[0]);

describe("notes panel", () => {
  test("[rh] C10: a row without a summary opens the reason, nenhuma releases and the link", () => {
    expect(panel({ reason: "prerelease_only", releases: "[]" })).toMatchObject({
      text: "Sem resumo: nenhuma release estável nova foi lida. As novidades são só pre-releases, que a análise ignora. Abra as notas no GitHub antes de atualizar.",
      muted: true, releases: [], notesUrl: "https://github.com/Sonarr/Sonarr/releases",
    });
    expect(panel({ reason: "no_range" })).toMatchObject({ text: "Sem resumo: Versão instalada desconhecida.", releases: [] });
    expect(panel({ reason: "fetch_failed" }).text).toBe("Sem resumo: Análise falhou, tentaremos de novo.");
    expect(panel({ notesRepo: null, reason: "no_notes_repo" }, { ...sonarr, notesRepo: null })).toMatchObject({ text: "Sem resumo: Sem repositório de notas.", notesUrl: null });
    expect(panel(null).text).toBe("Analisando as release notes…");
    // with a summary the panel carries the summary and both citations, and the releases read
    expect(panel({ verdict: "breaking", summary: "Mudou o caminho.", excerpt: "moved to /data/upload", security: true, securityExcerpt: "Fixes CVE-1", releases: JSON.stringify(["v1.119.0", "v1.118.3"]) })).toMatchObject({
      text: "Mudou o caminho.", muted: false, breakingExcerpt: "moved to /data/upload", securityExcerpt: "Fixes CVE-1", releases: ["v1.119.0", "v1.118.3"],
    });
    // a security citation counts only when the mark is on
    expect(panel({ summary: "ok", verdict: "safe", security: false, securityExcerpt: "ignored" }).securityExcerpt).toBeNull();
  });
});
