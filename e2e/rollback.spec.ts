import { eq } from "drizzle-orm";
import { expect, test, type Page } from "@playwright/test";
import { container, updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";
import { fixtureDb, resetFixture } from "./fixture";
import { action as menu, row } from "./helpers";

const DAY = 86_400_000;
const history = (page: Page, service: string) => page.getByTestId("history-row").filter({ hasText: service });

/** bookorbit: updated twice (the latest ready), streamystats updated with its image gone, uptime kuma updated and already undone. */
function seed() {
  resetFixture({ empty: true });
  const db = fixtureDb();
  const at = (days: number, h = 11) => new Date(Date.now() - days * DAY + h * 60_000);
  const base = { status: "done", requestedBy: E2E_ENV.ADMIN_EMAIL };
  db.insert(container).values([
    { name: "bookorbit", repo: "ghcr.io/bookorbit/bookorbit", image: "ghcr.io/bookorbit/bookorbit:v3.12.0", tag: "v3.12.0", tagKind: "fixed", version: "v3.12.0", notesRepo: "bookorbit/bookorbit", project: "app-stack", projectDir: "/home/guilherme/app", composeService: "bookorbit", updatable: true, refreshedAt: new Date() },
  ]).run();
  const prev = (id: string) => JSON.stringify({ images: { x: id }, tag: null });
  db.delete(updateRequest).run();
  db.insert(updateRequest).values([
    { ...base, container: "bookorbit", outcome: "updated", requestedAt: at(3), finishedAt: at(3), fromVersion: "v3.10.0", targetVersion: "v3.11.0", previous: prev("a"), rollbackReady: true, backup: "/home/guilherme/diun-dashboard/backups/bookorbit-20261203-090211.tar.gz" },
    { ...base, container: "bookorbit", outcome: "updated", requestedAt: at(0), finishedAt: at(0), fromVersion: "v3.11.0", targetVersion: "v3.12.0", previous: prev("b"), rollbackReady: true, backup: "/home/guilherme/diun-dashboard/backups/bookorbit-20261206-111948.tar.gz" },
    { ...base, container: "streamystats-nextjs-app-1", outcome: "updated", requestedAt: at(1), finishedAt: at(1), fromVersion: "2", targetVersion: "latest", previous: prev("c"), rollbackReady: false },
    { ...base, container: "uptime-kuma", outcome: "updated", requestedAt: at(4), finishedAt: at(4), fromVersion: "2.0.0", targetVersion: "2.0.1", previous: prev("d"), rollbackReady: true },
    { ...base, container: "gluetun", outcome: "rolled_back", requestedAt: at(5), finishedAt: at(5), fromVersion: "v3.40.0", targetVersion: "v3.41.0", detail: "A nova imagem falhou no health check." },
  ]).run();
  const undone = db.select().from(updateRequest).where(eq(updateRequest.container, "uptime-kuma")).get()!;
  db.insert(updateRequest).values({ ...base, container: "uptime-kuma", kind: "rollback", rollbackOf: undone.id, outcome: "reverted", requestedAt: at(2), finishedAt: at(2), fromVersion: "2.0.1", targetVersion: "2.0.0" }).run();
  return db;
}

test.beforeEach(async ({ page }) => {
  seed();
  await page.goto("/historico");
});

const action = (page: Page, service: string) => history(page, service).first().getByTestId("history-action");

test("[rh] C15: only a unit's latest updated request that is ready, not undone and not busy has an enabled Rollback", async ({ page }) => {
  const rows = history(page, "Bookorbit");
  await expect(rows).toHaveCount(2);
  // newest first: the latest update offers it, the older one does not
  await expect(rows.nth(0).getByRole("button", { name: "Rollback" })).toBeEnabled();
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
  // nothing is queued or running for the unit: with a request in flight the button goes away
  fixtureDb().insert(updateRequest).values({ container: "bookorbit", status: "queued", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: new Date() }).run();
  await page.reload();
  await expect(rows.nth(0).getByRole("button")).toHaveCount(0);
});

test("[rh] C16: a request whose image is gone or not checked yet shows Rollback disabled with the reason", async ({ page }) => {
  const gone = history(page, "Streamystats");
  await expect(action(page, "Streamystats").getByRole("button", { name: "Rollback" })).toBeDisabled();
  await expect(gone).toContainText("a imagem antiga foi removida do host");
  fixtureDb().update(updateRequest).set({ rollbackReady: null }).where(eq(updateRequest.container, "streamystats-nextjs-app-1")).run();
  await page.reload();
  await expect(action(page, "Streamystats").getByRole("button", { name: "Rollback" })).toBeDisabled();
  await expect(history(page, "Streamystats")).toContainText("a imagem antiga foi removida do host");
});

test("[rh] C17: an older, an already undone and a non-updated request offer nothing", async ({ page }) => {
  await expect(history(page, "Bookorbit").nth(1).getByTestId("history-action")).toBeEmpty();
  await expect(history(page, "Uptime Kuma").filter({ hasText: "Atualizado" }).getByTestId("history-action")).toBeEmpty();
  await expect(history(page, "Uptime Kuma").filter({ hasText: "Revertido" }).getByTestId("history-action")).toBeEmpty();
  await expect(history(page, "Gluetun").getByTestId("history-action")).toBeEmpty();
});

test("[rh] C18: Rollback opens the dialog, confirm waits for the box and Cancelar sends nothing", async ({ page }) => {
  await history(page, "Bookorbit").first().getByRole("button", { name: "Rollback" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Voltar Bookorbit de v3.12.0 para v3.11.0?");
  await expect(dialog).toContainText("Os dados dos volumes não voltam");
  await expect(dialog).toContainText("bookorbit-20261206-111948.tar.gz");
  const confirm = dialog.getByRole("button", { name: "Voltar para v3.11.0" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Entendi que os dados não serão restaurados").check();
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  expect(fixtureDb().select().from(updateRequest).where(eq(updateRequest.kind, "rollback")).all()).toHaveLength(1);
  // no backup: the dialog says so
  fixtureDb().update(updateRequest).set({ backup: null }).where(eq(updateRequest.targetVersion, "v3.12.0")).run();
  await page.reload();
  await history(page, "Bookorbit").first().getByRole("button", { name: "Rollback" }).click();
  await expect(page.getByRole("dialog")).toContainText("sem backup");
});

test("[rh] C19: confirming posts the rollback and lists the unit as Revertendo; 409 and 422 keep the dialog", async ({ page }) => {
  const open = async () => {
    await history(page, "Bookorbit").first().getByRole("button", { name: "Rollback" }).click();
    await page.getByRole("dialog").getByLabel("Entendi que os dados não serão restaurados").check();
  };
  // the unit gets busy after the page loaded: 409
  await open();
  const busy = fixtureDb().insert(updateRequest).values({ container: "bookorbit", status: "queued", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: new Date() }).returning().get();
  await page.getByRole("button", { name: "Voltar para v3.11.0" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Já existe uma atualização em andamento para este serviço.");
  await expect(page.getByRole("dialog")).toBeVisible();
  fixtureDb().delete(updateRequest).where(eq(updateRequest.id, busy.id)).run();
  // the image leaves the host after the page loaded: 422
  fixtureDb().update(updateRequest).set({ rollbackReady: false }).where(eq(updateRequest.targetVersion, "v3.12.0")).run();
  await page.getByRole("button", { name: "Voltar para v3.11.0" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("A imagem anterior não está mais no host.");
  fixtureDb().update(updateRequest).set({ rollbackReady: true }).where(eq(updateRequest.targetVersion, "v3.12.0")).run();
  // and now it goes through: 202, the dialog closes and the dashboard shows the unit as Revertendo
  await page.getByRole("button", { name: "Voltar para v3.11.0" }).click();
  await expect(page).toHaveURL(/\/$/);
  const unit = row(page, "bookorbit");
  await expect(unit.getByTestId("badge")).toHaveText("Revertendo");
  await expect(unit).toContainText("v3.12.0");
  await expect(unit).toContainText("v3.11.0");
  await expect(await menu(unit, /^Ignorar/)).toBeDisabled();
  expect(fixtureDb().select().from(updateRequest).where(eq(updateRequest.kind, "rollback")).all().at(-1)).toMatchObject({ status: "queued", container: "bookorbit", targetVersion: "v3.11.0" });
});
