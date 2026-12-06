import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { container, releaseAnalysis, updateRequest } from "../src/lib/db";
import { fixtureDb, resetFixture } from "./fixture";
import { noHorizontalScroll, row, rowTitled } from "./helpers";

test.beforeEach(async ({ page }) => {
  resetFixture();
  await page.goto("/");
});

test("C13 non-updatable containers are listed under só aviso without a button", async ({ page }) => {
  const notice = page.locator("section", { hasText: "Só aviso" });
  await expect(notice.getByText("banco de dados ou build local — sem botão")).toBeVisible();
  await expect(row(page, "planilha-db")).toBeVisible();
  // no update action: the chevron opens its notes, and the two links ignore or re-read
  await expect(row(page, "planilha-db").getByRole("button", { name: "Atualizar", exact: true })).toHaveCount(0);
  const pending = page.locator("section", { hasText: "ordenado por dias de atraso" });
  await expect(pending.locator("[data-testid=service-row]")).toHaveCount(8);
  await expect(pending.locator("[data-testid=service-row]").first()).toHaveAttribute("data-container", "gluetun");
});

test("C14 header shows inventory age and updates today", async ({ page }) => {
  await expect(page.getByTestId("header-line")).toHaveText(/^Inventário atualizado há 12 min · \d+ atualizações hoje$/);
});

test("C15 empty state reads tudo em dia", async ({ page }) => {
  resetFixture({ empty: true });
  await page.reload();
  await expect(page.getByText("Tudo em dia")).toBeVisible();
  await expect(page.locator("[data-testid=service-row]")).toHaveCount(0);
});

test("C16 phone width stacks rows without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await noHorizontalScroll(page);
  const stats = page.locator("[data-testid^=stat-]");
  const [a, b, c] = [await stats.nth(0).boundingBox(), await stats.nth(1).boundingBox(), await stats.nth(2).boundingBox()];
  expect(a!.y).toBe(b!.y);
  expect(c!.y).toBeGreaterThan(a!.y);
  const sonarr = row(page, "sonarr");
  const title = await sonarr.getByText("Sonarr", { exact: true }).boundingBox();
  const button = await sonarr.getByRole("button", { name: "Atualizar", exact: true }).boundingBox();
  expect(button!.y).toBeGreaterThan(title!.y + title!.height);
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar e atualizar" }).click();
  const dialog = await page.getByRole("dialog").boundingBox();
  expect(dialog).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
});

test("C26 safe update queues and shows atualizando", async ({ page }) => {
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await row(page, "sonarr").getByRole("button", { name: "Atualizar" }).click();
  expect((await posted).status()).toBe(202);
  await expect(row(page, "sonarr").getByTestId("badge")).toHaveText("Atualizando");
  await expect(row(page, "sonarr").getByRole("button", { name: "Atualizando…" })).toBeDisabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("C39 finished requests update the row", async ({ page }) => {
  const qbit = row(page, "qbittorrent");
  await expect(qbit.getByTestId("badge")).toHaveText("Rollback feito");
  await expect(qbit.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await expect(qbit).toContainText("Backup: qbittorrent-20261129-143200.tar.gz");
  const stream = row(page, "streamystats-nextjs-app-1");
  await expect(stream.getByTestId("badge")).toHaveText("Atualizando");
  // the runner re-inventories, then writes done (processRequest's refresh hook)
  const db = fixtureDb();
  db.update(container).set({ digest: "sha256:stream-new" }).where(eq(container.name, "streamystats-nextjs-app-1")).run();
  db.update(updateRequest).set({ status: "done", outcome: "updated", finishedAt: new Date() }).where(eq(updateRequest.container, "streamystats-nextjs-app-1")).run();
  await expect(stream).toHaveCount(0, { timeout: 10_000 });
});

test("C40 tentar de novo queues again", async ({ page }) => {
  const qbit = row(page, "qbittorrent");
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await qbit.getByRole("button", { name: "Tentar de novo" }).click();
  expect((await posted).status()).toBe(202);
  await expect(qbit.getByTestId("badge")).toHaveText("Atualizando");
  const queued = fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all();
  expect(queued.map((r) => r.container)).toEqual(["qbittorrent"]);
});

test.describe("not safe", () => {
  test("C40 tentar de novo queues again", async ({ page }) => {
    // not safe: the retry goes through the confirmation first
    fixtureDb().update(releaseAnalysis).set({ verdict: "unknown", reason: "fetch_failed", summary: null }).where(eq(releaseAnalysis.notesRepo, "qbittorrent/qBittorrent")).run();
    await page.reload();
    const qbit = row(page, "qbittorrent");
    await qbit.getByRole("button", { name: "Tentar de novo" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Análise falhou, tentaremos de novo")).toBeVisible();
    await dialog.getByLabel("Li o trecho e já ajustei o que for preciso").check();
    const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Atualizar mesmo assim" }).click();
    expect((await posted).status()).toBe(202);
    await expect(qbit.getByTestId("badge")).toHaveText("Atualizando");
  });
});

test("C44 breaking dialog requires the acknowledgement", async ({ page }) => {
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar e atualizar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Atualizar Immich de v3.4.2 para v3.5.0?");
  await expect(dialog.getByText(/DB_HOSTNAME, DB_USERNAME/)).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Atualizar mesmo assim" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  expect(fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all()).toEqual([]);
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar e atualizar" }).click();
  await page.getByLabel("Li o trecho e já ajustei o que for preciso").check();
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Atualizar mesmo assim" }).click();
  expect((await posted).status()).toBe(202);
  await expect(rowTitled(page, "Immich").getByTestId("badge")).toHaveText("Atualizando");
  const [queued] = fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all();
  expect(queued.container).toMatch(/^immich_(server|machine_learning)$/);
  const shown = fixtureDb().select().from(releaseAnalysis).where(eq(releaseAnalysis.notesRepo, "immich-app/immich")).get()!;
  expect(queued.analysisId).toBe(shown.id);
  expect(queued.targetVersion).toBe("v3.5.0");
});

test("C45 unknown verdict opens the dialog with the reason", async ({ page }) => {
  await row(page, "gluetun").getByRole("button", { name: "Atualizar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("badge")).toHaveText("Inconclusivo");
  await expect(dialog.getByText("Versão instalada desconhecida")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Atualizar mesmo assim" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  // not analysed yet
  await row(page, "uptime-kuma").getByRole("button", { name: "Atualizar" }).click();
  await expect(dialog.getByTestId("badge")).toHaveText("Analisando…");
  await expect(dialog.getByText("Analisando as release notes…")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Atualizar mesmo assim" })).toBeDisabled();
});

test("C61 batch button queues every safe row", async ({ page }) => {
  const pending = page.locator("section", { hasText: "ordenado por dias de atraso" });
  await pending.getByRole("button", { name: "Atualizar 3 seguras" }).click();
  await pending.getByRole("button", { name: "Confirmar 3 atualizações" }).click();
  for (const name of ["sonarr", "traefik", "radarr"]) await expect(row(page, name).getByText("Atualizando", { exact: true })).toBeVisible();
  const queued = fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all().map((r) => r.container).sort();
  expect(queued).toEqual(["radarr", "sonarr", "traefik"]);
  await expect(pending.getByRole("button", { name: /seguras$/ })).toHaveCount(0);
});
