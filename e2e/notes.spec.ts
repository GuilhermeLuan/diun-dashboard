import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { dismissal, releaseAnalysis } from "../src/lib/db";
import { fixtureDb, resetFixture } from "./fixture";
import { action, noHorizontalScroll, row, rowTitled } from "./helpers";

const SECURITY = "Fixes CVE-2026-1182: TLS certificate verification could be skipped on reconnect.";
const panel = (page: import("@playwright/test").Page) => page.getByTestId("notes-panel");

test.beforeEach(async ({ page }) => {
  resetFixture();
  // traefik fixes a vulnerability, with its sentence; the immich analysis does too, beside its breaking change
  const db = fixtureDb();
  db.update(releaseAnalysis).set({ security: true, securityExcerpt: SECURITY }).where(eq(releaseAnalysis.notesRepo, "traefik/traefik")).run();
  db.update(releaseAnalysis).set({ security: true, securityExcerpt: "Security: expired shared links no longer grant access to album assets." }).where(eq(releaseAnalysis.notesRepo, "immich-app/immich")).run();
  db.update(releaseAnalysis).set({ security: false }).where(eq(releaseAnalysis.notesRepo, "Sonarr/Sonarr")).run();
  await page.goto("/");
});

test("[rh] C6: a row whose analysis found a security fix shows the Segurança mark beside its verdict", async ({ page }) => {
  const traefik = row(page, "traefik");
  await expect(traefik.getByTestId("badge")).toHaveText(["Segurança"]);
  await expect(rowTitled(page, "Immich").getByTestId("badge")).toHaveText(["Breaking change", "Segurança"]);
});

test("[rh] C7: a row with the mark null or false shows no Segurança mark", async ({ page }) => {
  await expect(row(page, "sonarr").getByTestId("badge")).toHaveCount(0);
  await expect(row(page, "radarr").getByTestId("badge")).toHaveCount(0);
  await expect(page.getByText("Segurança", { exact: true })).toHaveCount(2);
});

test("[rh] C8: clicking the row or the chevron opens the panel with its parts, and again closes it", async ({ page }) => {
  const immich = rowTitled(page, "Immich");
  await immich.getByText("Immich", { exact: true }).click();
  await expect(panel(page)).toHaveCount(1);
  const p = panel(page);
  await expect(p.getByTestId("cite-security")).toContainText("Correção de segurança em v3.5.0");
  await expect(p.getByTestId("cite-security")).toContainText("“Security: expired shared links no longer grant access to album assets.”");
  await expect(p.getByTestId("cite-breaking")).toContainText("Trecho de v3.5.0");
  await expect(p.getByTestId("cite-breaking")).toContainText("DB_HOSTNAME");
  // security above breaking
  const [s, b] = [await p.getByTestId("cite-security").boundingBox(), await p.getByTestId("cite-breaking").boundingBox()];
  expect(s!.y).toBeLessThan(b!.y);
  await expect(p).toContainText("Releases lidas");
  await expect(p).toContainText("v3.5.0, v3.4.4, v3.4.3");
  await expect(p.getByRole("link", { name: "immich-app/immich/releases" })).toHaveAttribute("href", "https://github.com/immich-app/immich/releases");
  await immich.getByText("Immich", { exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  // the chevron opens it the same way
  await immich.getByTestId("row-chevron").click();
  await expect(panel(page)).toHaveCount(1);
  await immich.getByTestId("row-chevron").click();
  await expect(panel(page)).toHaveCount(0);
  // clicking inside the panel does not close it
  await row(page, "sonarr").getByText("Sonarr", { exact: true }).click();
  await panel(page).getByText("Releases lidas").click();
  await expect(panel(page)).toHaveCount(1);
});

test("[rh] C9: the buttons of the row act without opening or closing the panel", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await expect(panel(page)).toHaveCount(0);
  // "Ignorar versão" confirmed: the row leaves the list and a dismissal is stored, with no panel opened
  await (await action(row(page, "qbittorrent"), /^Ignorar/)).click();
  await expect(row(page, "qbittorrent")).toHaveCount(0);
  expect(fixtureDb().select().from(dismissal).all()).toHaveLength(1);
  // "Já atualizei" asks the runner to read the containers again: the page shows it is checking
  await (await action(row(page, "radarr"), "Já atualizei")).click();
  await expect(row(page, "radarr").getByRole("status")).toHaveText("Relendo os containers…");
  await expect(panel(page)).toHaveCount(0);
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await row(page, "sonarr").getByRole("button", { name: "Atualizar", exact: true }).click();
  expect((await posted).status()).toBe(202);
  await expect(panel(page)).toHaveCount(0);
  // open, then use a button: it stays open
  await row(page, "traefik").getByTestId("row-chevron").click();
  await expect(panel(page)).toHaveCount(1);
  await (await action(row(page, "traefik"), "Já atualizei")).click();
  await expect(panel(page)).toHaveCount(1);
});

test("[rh] C11: Enter or Space on the chevron toggles the panel and it exposes aria-expanded", async ({ page }) => {
  const chevron = row(page, "traefik").getByTestId("row-chevron");
  await expect(chevron).toHaveAttribute("aria-expanded", "false");
  await chevron.focus();
  await page.keyboard.press("Enter");
  await expect(chevron).toHaveAttribute("aria-expanded", "true");
  await expect(panel(page)).toHaveCount(1);
  await page.keyboard.press("Space");
  await expect(chevron).toHaveAttribute("aria-expanded", "false");
  await expect(panel(page)).toHaveCount(0);
});

test("[rh] C12: a row with an update running still opens its panel and keeps its buttons disabled", async ({ page }) => {
  const stream = row(page, "streamystats-nextjs-app-1");
  await expect(stream.getByRole("button", { name: "Atualizar", exact: true })).toHaveCount(0);
  await stream.getByTestId("row-chevron").click();
  await expect(panel(page)).toContainText("Melhorias no job server.");
  await expect(await action(stream, /^Ignorar/)).toBeDisabled();
});

test("[rh] C13: a reload shows every panel closed", async ({ page }) => {
  await row(page, "traefik").getByTestId("row-chevron").click();
  await row(page, "radarr").getByTestId("row-chevron").click();
  await expect(panel(page)).toHaveCount(2);
  await page.reload();
  await expect(panel(page)).toHaveCount(0);
});

test("[rh] C14: at 390 px the panel stacks its columns and the page does not scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await rowTitled(page, "Immich").getByTestId("row-chevron").click();
  await expect(panel(page)).toHaveCount(1);
  await noHorizontalScroll(page);
  const [summary, releases] = [await panel(page).locator("p").first().boundingBox(), await panel(page).getByText("Releases lidas").boundingBox()];
  expect(releases!.y).toBeGreaterThan(summary!.y + summary!.height);
  const box = await panel(page).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
});

test("a row known by its commit shows the commits read and links to their comparison (AD-017)", async ({ page }) => {
  await row(page, "gluetun").getByTestId("row-chevron").click();
  await expect(panel(page)).toContainText(/Commits lidos\s*nenhum/);
  await expect(panel(page).getByRole("link")).toHaveAttribute("href", "https://github.com/qdm12/gluetun/commits");
  fixtureDb().update(releaseAnalysis).set({ verdict: "safe", reason: null, summary: "Correções no proxy.", releases: JSON.stringify(["4547f12"]) }).where(eq(releaseAnalysis.notesRepo, "qdm12/gluetun")).run();
  await page.reload();
  await expect(row(page, "gluetun")).toContainText("4547f12");
  await row(page, "gluetun").getByTestId("row-chevron").click();
  await expect(panel(page)).toContainText("e524bca...4547f12");
  await expect(panel(page).getByRole("link")).toHaveAttribute("href", "https://github.com/qdm12/gluetun/compare/e524bca...4547f12");
});
