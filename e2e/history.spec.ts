import { expect, test } from "@playwright/test";
import { resetFixture } from "./fixture";

test("C41 history lists newest requests first", async ({ page }) => {
  resetFixture();
  await page.goto("/");
  await page.getByRole("link", { name: "Histórico" }).click();
  await expect(page).toHaveURL(/\/historico$/);
  const rows = page.getByTestId("history-row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText("Streamystats");
  await expect(rows.nth(1)).toContainText("Rollback feito");
  await expect(rows.nth(2)).toContainText("Atualizado");
  await expect(rows.nth(3)).toContainText("Sem novidade");
  await expect(rows.nth(4)).toContainText("Recusado");
});
