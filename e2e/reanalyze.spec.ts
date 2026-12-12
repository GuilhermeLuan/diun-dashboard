import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { releaseAnalysis, setting } from "../src/lib/db";
import { fixtureDb, resetFixture } from "./fixture";
import { row } from "./helpers";

test.beforeEach(async ({ page }) => {
  resetFixture();
  fixtureDb().delete(setting).run();
  await page.goto("/");
});

test("RAN 22 27 'Analisar de novo' marks the row analysing and the page shows the new result by itself", async ({ page }) => {
  const sonarr = row(page, "sonarr");
  await expect(sonarr.getByTestId("badge").first()).toHaveText("Seguro");
  await sonarr.getByRole("button", { name: "Analisar de novo" }).click();
  await expect(sonarr.getByTestId("badge").first()).toHaveText("Analisando…");
  await expect(sonarr.getByRole("button", { name: "Analisando…" }).first()).toBeDisabled();

  // the runner's turn: a new answer in place of the old one, and the request closed
  const db = fixtureDb();
  db.update(releaseAnalysis).set({ verdict: "breaking", excerpt: "x", summary: "novo resumo" }).where(eq(releaseAnalysis.notesRepo, "Sonarr/Sonarr")).run();
  db.delete(setting).run();
  await expect(sonarr.getByTestId("badge").first()).toHaveText("Breaking change", { timeout: 10_000 });
  await expect(sonarr.getByRole("button", { name: "Analisar de novo" })).toBeVisible();
});

test("RAN 24 'Reanalisar falhas' appears with the count of failed rows and asks for all of them", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Reanalisar falhas/ })).toHaveCount(0);
  const db = fixtureDb();
  db.update(releaseAnalysis).set({ verdict: "unknown", reason: "fetch_failed" }).where(eq(releaseAnalysis.notesRepo, "Sonarr/Sonarr")).run();
  db.update(releaseAnalysis).set({ verdict: "unknown", reason: "fetch_failed" }).where(eq(releaseAnalysis.notesRepo, "Radarr/Radarr")).run();
  await page.reload();
  const all = page.getByRole("button", { name: "Reanalisar falhas · 2" });
  await expect(all).toBeVisible();
  await all.click();
  await expect(row(page, "sonarr").getByTestId("badge").first()).toHaveText("Analisando…");
  await expect(row(page, "radarr").getByTestId("badge").first()).toHaveText("Analisando…");
  await expect(page.getByRole("button", { name: /Reanalisar falhas/ })).toHaveCount(0);
});

test("RAN 30 a row of 'Só aviso' offers 'Analisar de novo' too", async ({ page }) => {
  await expect(row(page, "planilha-db").getByRole("button", { name: "Analisar de novo" })).toBeVisible();
});
