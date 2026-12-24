import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { container, host, releaseAnalysis, updateEvent, updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";
import { fixtureDb, resetFixture } from "./fixture";
import { action } from "./helpers";

const remote = (page: import("@playwright/test").Page) => page.locator('[data-testid=service-row][data-host="pc-console"]');

/** The ML on pc-console, v3.4.2-cuda with a v3.5.0-cuda notice and a safe analysis, beside the fixture's init01 rows. */
function seed(o: { offline?: boolean } = {}) {
  resetFixture();
  const db = fixtureDb();
  const at = new Date(Date.UTC(2026, 11, 6, 14, 42));
  db.delete(host).run();
  db.insert(host).values([{ name: "init01", reachable: true, checkedAt: new Date() }, { name: "pc-console", reachable: !o.offline, checkedAt: at }]).run();
  db.insert(container).values({
    host: "pc-console", name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", image: "ghcr.io/immich-app/immich-machine-learning:v3.4.2-cuda", tag: "v3.4.2-cuda",
    tagKind: "fixed", version: "v3.4.2-cuda", versionSource: "tag", notesRepo: "immich-app/immich", project: "immich_remote_ml", projectDir: "/home/guilherme/immich-ml", composeService: "immich-machine-learning",
    updatable: true, refreshedAt: new Date(),
  }).run();
  db.insert(updateEvent).values({ receivedAt: new Date(Date.now() - 2 * 86_400_000), status: "new", image: "ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", digest: "sha256:mlcuda" }).run();
  db.insert(releaseAnalysis).values({ notesRepo: "immich-app/immich", fromVersion: "v3.4.2-cuda", toVersion: "v3.5.0-cuda", verdict: "safe", summary: "Atualiza modelos de reconhecimento facial. Nada para ajustar.", releases: JSON.stringify(["v3.5.0"]), analysedAt: new Date() }).run();
  return db;
}

test("[rh] C41: a remote row shows its host tag and an init01 row shows none", async ({ page }) => {
  seed();
  await page.goto("/");
  await expect(remote(page)).toHaveCount(1);
  await expect(remote(page).getByTestId("host-tag")).toHaveText("pc-console");
  await expect(remote(page)).toContainText("v3.4.2-cuda");
  await expect(remote(page)).toContainText("v3.5.0-cuda");
  await expect(page.locator('[data-testid=service-row][data-host="init01"]').getByTestId("host-tag")).toHaveCount(0);
  // "Atualizar" names the host, so the request is for pc-console and not for the init01 container of the same name
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/updates") && r.request().method() === "POST");
  await remote(page).getByRole("button", { name: "Atualizar", exact: true }).click();
  expect((await posted).status()).toBe(202);
  expect(fixtureDb().select().from(updateRequest).where(eq(updateRequest.container, "immich_machine_learning")).get()).toMatchObject({ host: "pc-console", status: "queued" });
});

test("[rh] C42: a row of an offline host shows Offline, the text and disabled actions with the reason", async ({ page }) => {
  seed({ offline: true });
  await page.goto("/");
  const ml = remote(page);
  await expect(ml.getByTestId("badge")).toHaveText("Offline");
  await expect(ml).toContainText("pc-console não respondeu desde 11:42. Mostrando o último estado conhecido.");
  await expect(ml).toContainText("Indisponível: host offline");
  await expect(ml.getByRole("button", { name: "Atualizar", exact: true })).toBeDisabled();
  for (const name of ["Já atualizei", /^Ignorar/]) await expect(await action(ml, name)).toBeDisabled();
  await page.keyboard.press("Escape");
  // the other host is not affected
  await expect(page.locator('[data-testid=service-row][data-container="sonarr"]').getByRole("button", { name: "Atualizar", exact: true })).toBeEnabled();
  // it can still be read: the panel opens with the last analysis
  await ml.getByTestId("row-chevron").click();
  await expect(page.getByTestId("notes-panel")).toContainText("Atualiza modelos de reconhecimento facial.");
});

test("[rh] C50: Histórico shows the host tag beside a remote request's service", async ({ page }) => {
  const db = seed();
  db.insert(updateRequest).values({ container: "immich_machine_learning", host: "pc-console", status: "done", outcome: "updated", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: new Date(), finishedAt: new Date(), fromVersion: "v3.4.1-cuda", targetVersion: "v3.4.2-cuda" }).run();
  await page.goto("/historico");
  const rows = page.getByTestId("history-row").filter({ hasText: "v3.4.1-cuda" });
  await expect(rows).toHaveCount(1);
  await expect(rows.getByTestId("host-tag")).toHaveText("pc-console");
  // an init01 request has none
  await expect(page.getByTestId("history-row").filter({ hasText: "4.0.14" }).getByTestId("host-tag")).toHaveCount(0);
});
