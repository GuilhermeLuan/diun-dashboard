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
  const notice = page.getByTestId("group-aviso");
  await expect(notice.getByText("banco de dados ou build local, sem botão")).toBeVisible();
  await expect(row(page, "planilha-db")).toBeVisible();
  // no update action: the chevron opens its notes, and the menu ignores or re-reads
  await expect(row(page, "planilha-db").getByRole("button", { name: "Atualizar", exact: true })).toHaveCount(0);
});

test("each pending row is listed under what it needs", async ({ page }) => {
  const names = (group: string) => page.getByTestId(group).locator("[data-testid=service-row]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-container")));
  await expect(page.getByRole("heading", { name: "8 atualizações pendentes" })).toBeVisible();
  const [first, immich, gluetun] = await names("group-voce");
  expect([first, gluetun]).toEqual(["qbittorrent", "gluetun"]);
  expect(immich).toMatch(/^immich_/);
  expect(await names("group-prontas")).toEqual(["sonarr", "traefik", "radarr"]);
  expect(await names("group-andamento")).toEqual(["streamystats-nextjs-app-1", "uptime-kuma"]);
});

test("C14 header shows the inventory age", async ({ page }) => {
  await expect(page.getByTestId("header-line")).toHaveText("Inventário lido há 12 min");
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
  const sonarr = row(page, "sonarr");
  const title = await sonarr.getByText("Sonarr", { exact: true }).boundingBox();
  const button = await sonarr.getByRole("button", { name: "Atualizar", exact: true }).boundingBox();
  expect(button!.y).toBeGreaterThan(title!.y + title!.height);
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar" }).click();
  const dialog = await page.getByRole("dialog").boundingBox();
  // a bottom sheet
  expect(dialog).toMatchObject({ x: 0, width: 390 });
  expect(dialog!.y + dialog!.height).toBeCloseTo(844, 0);
});

test("C26 safe update queues and shows atualizando", async ({ page }) => {
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await row(page, "sonarr").getByRole("button", { name: "Atualizar" }).click();
  expect((await posted).status()).toBe(202);
  await expect(row(page, "sonarr").getByTestId("badge")).toHaveText("Atualizando");
  await expect(row(page, "sonarr").getByRole("button", { name: "Atualizar", exact: true })).toHaveCount(0);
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
  expect(queued).toMatchObject([{ container: "qbittorrent", skipBackup: false }]);
});

test("AD-016 a failed backup offers an update without one", async ({ page }) => {
  const qbit = row(page, "qbittorrent");
  // any other failure does not offer it
  await qbit.getByRole("button", { name: /^Mais ações/ }).click();
  await expect(qbit.getByRole("button", { name: "Já atualizei" })).toBeVisible();
  await expect(qbit.getByRole("button", { name: "Atualizar sem backup" })).toHaveCount(0);
  fixtureDb().update(updateRequest).set({ outcome: "backup_failed", detail: "Backup de 4.1 GB passa do limite de 2 GB; nada mudou." }).where(eq(updateRequest.container, "qbittorrent")).run();
  await page.reload();
  await qbit.getByRole("button", { name: /^Mais ações/ }).click();
  await qbit.getByRole("button", { name: "Atualizar sem backup" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Sem cópia dos dados")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Atualizar mesmo assim" })).toBeDisabled();
  await dialog.getByLabel("Aceito atualizar sem backup").check();
  await dialog.getByRole("button", { name: "Atualizar mesmo assim" }).click();
  await expect(qbit.getByTestId("badge")).toHaveText("Atualizando");
  const queued = fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all();
  expect(queued).toMatchObject([{ container: "qbittorrent", skipBackup: true }]);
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
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Atualizar Immich de v3.4.2 para v3.5.0?");
  await expect(dialog.getByText(/DB_HOSTNAME, DB_USERNAME/)).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Atualizar mesmo assim" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  expect(fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all()).toEqual([]);
  await rowTitled(page, "Immich").getByRole("button", { name: "Revisar" }).click();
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
  await row(page, "gluetun").getByRole("button", { name: "Revisar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("badge")).toHaveText("Inconclusivo");
  await expect(dialog.getByText("Versão instalada desconhecida")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Atualizar mesmo assim" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  // not analysed yet
  await row(page, "uptime-kuma").getByRole("button", { name: "Atualizar" }).click();
  await expect(dialog.getByTestId("badge")).toHaveText("Analisando");
  await expect(dialog.getByText("Analisando as release notes…")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Atualizar mesmo assim" })).toBeDisabled();
});

test("C61 batch button queues every safe row", async ({ page }) => {
  const pending = page.getByTestId("group-prontas");
  await pending.getByRole("button", { name: "Atualizar 3 seguras" }).click();
  await pending.getByRole("button", { name: "Confirmar 3 atualizações" }).click();
  for (const name of ["sonarr", "traefik", "radarr"]) await expect(row(page, name).getByText("Atualizando", { exact: true })).toBeVisible();
  const queued = fixtureDb().select().from(updateRequest).where(eq(updateRequest.status, "queued")).all().map((r) => r.container).sort();
  expect(queued).toEqual(["radarr", "sonarr", "traefik"]);
  await expect(pending.getByRole("button", { name: /seguras$/ })).toHaveCount(0);
});
