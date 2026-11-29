import { expect, test } from "@playwright/test";
import { updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";
import { fixtureDb, resetFixture } from "./fixture";

test("C41 history lists newest requests first", async ({ page }) => {
  resetFixture();
  await page.goto("/");
  await page.getByRole("link", { name: "Histórico" }).click();
  await expect(page).toHaveURL(/\/historico$/);
  const rows = page.getByTestId("history-row");
  // the running Streamystats request stays on its dashboard row
  await expect(rows).toHaveCount(5);
  const expected = [
    ["qBittorrent", "5.1.2", "5.1.3", "Rollback feito"],
    ["Sonarr", "4.0.14", "4.0.15", "Atualizado"],
    ["Uptime Kuma", "2.0.0", "2.0.1", "Recusado"],
    ["Prowlarr", "1.37", "1.38", "Sem novidade"],
    ["Papra", "0.9.1", "0.9.2", "Backup falhou"],
  ];
  for (const [i, [name, from, to, label]] of expected.entries()) {
    await expect(rows.nth(i)).toContainText(name);
    await expect(rows.nth(i)).toContainText(`${from}${to}`);
    await expect(rows.nth(i).getByTestId("badge")).toHaveText(label);
    await expect(rows.nth(i)).toContainText("Guilherme");
  }

  // only the newest 100
  const at = Date.now();
  fixtureDb().insert(updateRequest).values(Array.from({ length: 105 }, (_, i) => ({ container: "sonarr", status: "done", outcome: "updated", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: new Date(at + i * 1000), fromVersion: `old-${i}` }))).run();
  await page.reload();
  await expect(rows).toHaveCount(100);
  await expect(rows.first()).toContainText("old-104");
  await expect(rows.last()).toContainText("old-5");
});
