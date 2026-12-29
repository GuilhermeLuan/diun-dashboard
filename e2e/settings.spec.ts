import { expect, test } from "@playwright/test";
import { clearRequestedAt, finishClear } from "../src/lib/backups";
import { fixtureDb } from "./fixture";
import { noHorizontalScroll } from "./helpers";

test("LLM-10 LLM-13 LLM-14 saves the primary model chosen on the Configurações tab", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Configurações" }).click();
  await expect(page).toHaveURL(/\/configuracoes$/);
  await expect(page.getByRole("heading", { name: "Principal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fallback" })).toBeVisible();
  await expect(page.getByLabel("Provedor Fallback")).toHaveValue("");

  await page.getByLabel("Provedor Principal").selectOption("ollama");
  await expect(page.getByText("Não foi possível listar os modelos de Ollama.")).toBeVisible();
  await page.getByLabel("Modelo Principal").fill("qwen2.5:3b-instruct");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Configuração salva.");

  await page.reload();
  await expect(page.getByLabel("Provedor Principal")).toHaveValue("ollama");
  await expect(page.getByLabel("Modelo Principal")).toHaveValue("qwen2.5:3b-instruct");
});

test("LLM-17 asks for a model when the primary has none", async ({ page }) => {
  await page.goto("/configuracoes");
  await page.getByLabel("Provedor Principal").selectOption("ollama");
  await page.getByLabel("Modelo Principal").fill("");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Escolha um modelo.");
});

test("saves the backup limit and refuses one out of range", async ({ page }) => {
  await page.goto("/configuracoes");
  const limit = page.getByLabel("Limite por backup em GB");
  await expect(limit).toHaveValue("2");
  await limit.fill("5");
  await page.getByRole("button", { name: "Salvar limite" }).click();
  await expect(page.getByRole("status")).toHaveText("Limite salvo.");
  await page.reload();
  await expect(limit).toHaveValue("5");
  await limit.fill("500");
  await page.getByRole("button", { name: "Salvar limite" }).click();
  await expect(page.getByRole("status")).toHaveText("Use um limite entre 1 e 20 GB.");
});

test("clears the backups after a confirmation and shows the runner's result", async ({ page }) => {
  await page.goto("/configuracoes");
  await page.getByRole("button", { name: "Limpar backups" }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Apagar backups" });
  await expect(confirm).toBeDisabled();
  expect(clearRequestedAt(fixtureDb())).toBeNull();
  await page.getByLabel("Entendi que os backups não voltam").check();
  await confirm.click();
  await expect(page.getByRole("button", { name: "Limpando…" })).toBeDisabled();
  expect(clearRequestedAt(fixtureDb())).not.toBeNull();
  finishClear(fixtureDb(), "3 backups apagados.");
  await expect(page.getByRole("status")).toHaveText("3 backups apagados.", { timeout: 10_000 });
  await page.screenshot({ path: "test-results/backups-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noHorizontalScroll(page);
  await page.screenshot({ path: "test-results/backups-phone.png", fullPage: true });
});
