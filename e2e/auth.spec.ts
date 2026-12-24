import Database from "better-sqlite3";
import { expect, test } from "@playwright/test";
import { E2E_ENV } from "./env";
import { resetFixture } from "./fixture";
import { signIn } from "./helpers";

test.beforeEach(() => {
  resetFixture();
});

test("C3 sign-up is refused with 403", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", { data: { email: "intruso@example.com", password: "senha-intruso-1", name: "x" } });
  expect(res.status()).toBe(403);
  const users = new Database(E2E_ENV.DB_PATH, { readonly: true }).prepare("select email from user").all();
  expect(users).toEqual([{ email: E2E_ENV.ADMIN_EMAIL }]);
});

test("C4 pages redirect to login without a session", async ({ request, page }) => {
  for (const path of ["/", "/historico"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers().location).toMatch(/\/login$/);
  }
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Entrar no Diun Dashboard" })).toBeVisible();
});

test("C5 signs in and lands on the dashboard", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { name: "8 atualizações pendentes" })).toBeVisible();
  expect((await page.context().cookies()).some((c) => c.name.includes("session_token"))).toBe(true);
});

test("C6 wrong password shows the error and keeps the email", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(E2E_ENV.ADMIN_EMAIL);
  await page.getByLabel("Senha").fill("senha-errada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("E-mail")).toHaveValue(E2E_ENV.ADMIN_EMAIL);
});

test("C7 update routes answer 401 without a session", async ({ request }) => {
  const post = await request.post("/api/updates", { data: { container: "sonarr" } });
  expect(post.status()).toBe(401);
  expect(await post.json()).toEqual({ error: "unauthorized", message: "Faça login para continuar." });
  const get = await request.get("/api/updates/1");
  expect(get.status()).toBe(401);
  expect(await get.json()).toEqual({ error: "unauthorized", message: "Faça login para continuar." });
});

test("[rh] C20: the rollback route answers 401 without a session", async ({ request }) => {
  const res = await request.post("/api/updates/1/rollback");
  expect(res.status(), await res.text()).toBe(401);
  expect(await res.json()).toEqual({ error: "unauthorized", message: "Faça login para continuar." });
});
