import { expect, type Locator, type Page } from "@playwright/test";
import { E2E_ENV } from "./env";

export async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(E2E_ENV.ADMIN_EMAIL);
  await page.getByLabel("Senha").fill(E2E_ENV.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("/");
}

export const row = (page: Page, container: string) => page.locator(`[data-testid=service-row][data-container="${container}"]`);

export async function noHorizontalScroll(page: Page) {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scroll).toBeLessThanOrEqual(width);
}

// a multi-container unit's row is keyed by whichever member Diun noticed first, so find it by title
export const rowTitled = (page: Page, title: string) => page.locator("[data-testid=service-row]", { has: page.getByText(title, { exact: true }) });

/** Opens a row's "⋯" and returns one of its actions. */
export async function action(row: Locator, name: string | RegExp) {
  const more = row.getByRole("button", { name: /^Mais ações/ });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  return row.getByRole("button", { name, exact: typeof name === "string" });
}
