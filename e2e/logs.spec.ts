import { expect, test } from "@playwright/test";
import { appLog } from "../src/lib/db";
import { logEvent } from "../src/lib/logs";
import { fixtureDb } from "./fixture";

process.env.LOG_STDOUT = "off";

test("LOG tab lists the newest first, filters the errors and says when there is nothing", async ({ page }) => {
  const db = fixtureDb();
  db.delete(appLog).run();
  await page.goto("/");
  await page.getByRole("link", { name: "Logs" }).click();
  await expect(page).toHaveURL(/\/logs$/);
  await expect(page.getByText("Nenhum evento registrado.")).toBeVisible();

  const t = Date.now();
  logEvent(db, "info", "inventario", "primeiro", undefined, new Date(t - 3000));
  logEvent(db, "error", "modelo", "segundo com erro", "status: 503", new Date(t - 2000));
  logEvent(db, "warn", "host", "terceiro", undefined, new Date(t - 1000));
  await page.reload();
  const rows = page.getByTestId("log-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("terceiro");
  await expect(rows.nth(1)).toContainText("segundo com erro");
  await expect(rows.nth(1)).toContainText("status: 503");
  await expect(rows.nth(2)).toContainText("primeiro");

  await page.getByRole("link", { name: "Só erros" }).click();
  await expect(page).toHaveURL(/nivel=erro/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("segundo com erro");
});
