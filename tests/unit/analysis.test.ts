import { describe, expect, test } from "vitest";
import { HISTORY_LABELS, UNKNOWN_REASON_TEXT, selectReleases, verifyVerdict } from "@/lib/analysis";

const rel = (tag_name: string, prerelease = false) => ({ tag_name, body: `notes ${tag_name}`, prerelease });

describe("analysis rules", () => {
  test("C42 selects the release range", () => {
    const all = [rel("v3.5.0"), rel("v3.5.0-rc.1", true), rel("v3.4.4"), rel("v3.4.3"), rel("v3.4.2"), rel("v3.6.0")];
    expect(selectReleases(all, "v3.4.2", "v3.5.0").map((r) => r.tag_name)).toEqual(["v3.5.0", "v3.4.4", "v3.4.3"]);
    expect(selectReleases(all, "v3.4.2", "digest:abc").map((r) => r.tag_name)).toEqual(["v3.6.0", "v3.5.0", "v3.4.4", "v3.4.3"]);
    const many = Array.from({ length: 30 }, (_, i) => rel(`1.${i + 1}.0`));
    const picked = selectReleases(many, "1.0.0", "1.30.0");
    expect(picked).toHaveLength(20);
    expect(picked[0].tag_name).toBe("1.30.0");
    expect(picked.at(-1)!.tag_name).toBe("1.11.0");
  });

  test("C43 rejects an unverified excerpt", () => {
    const notes = "BREAKING: DB_HOSTNAME renamed to IMMICH_DB_HOSTNAME.";
    expect(verifyVerdict({ verdict: "breaking", excerpt: "DB_HOSTNAME renamed to IMMICH_DB_HOSTNAME", summary: "s" }, notes)).toMatchObject({ verdict: "breaking", excerpt: "DB_HOSTNAME renamed to IMMICH_DB_HOSTNAME" });
    expect(verifyVerdict({ verdict: "breaking", excerpt: "the database was dropped", summary: "s" }, notes)).toEqual({ verdict: "unknown", reason: "unverified_excerpt", excerpt: null, summary: "s" });
    expect(verifyVerdict({ verdict: "breaking", excerpt: "" }, notes)).toMatchObject({ verdict: "unknown", reason: "unverified_excerpt" });
    expect(verifyVerdict({ verdict: "maybe" }, notes)).toMatchObject({ verdict: "unknown", reason: "unverified_excerpt" });
    expect(verifyVerdict({ verdict: "safe", summary: "ok" }, notes)).toMatchObject({ verdict: "safe" });
  });

  test("C46 maps unknown reasons to sentences", () => {
    expect(UNKNOWN_REASON_TEXT).toEqual({
      no_range: "Versão instalada desconhecida",
      no_notes_repo: "Sem repositório de notas",
      fetch_failed: "Análise falhou, tentaremos de novo",
      unverified_excerpt: "Análise inconclusiva",
      prerelease_only: "Só há pre-releases novas (canal de testes)",
    });
  });

  test("C41 maps outcomes to history labels", () => {
    expect(HISTORY_LABELS).toEqual({
      updated: "Atualizado", rolled_back: "Rollback feito", reverted: "Revertido", rollback_unhealthy: "Precisa de atenção", backup_failed: "Backup falhou",
      no_update: "Sem novidade", refused: "Recusado", failed: "Falhou",
    });
  });
});

test("C42 selects the release range", () => {
  const rel = (tag_name: string, prerelease = false) => ({ tag_name, body: tag_name, prerelease, draft: false });
  const picked = selectReleases([rel("v6.4.6.10800"), rel("v6.4.5.10700"), rel("v6.5.0.10900", true), rel("v6.4.4.10685")], "6.4.4.10685-ls321", "digest:abc");
  expect(picked.map((r) => r.tag_name)).toEqual(["v6.4.6.10800", "v6.4.5.10700"]);
});
