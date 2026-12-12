import { expect, test } from "@playwright/test";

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
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("status")).toHaveText("Configuração salva.");

  await page.reload();
  await expect(page.getByLabel("Provedor Principal")).toHaveValue("ollama");
  await expect(page.getByLabel("Modelo Principal")).toHaveValue("qwen2.5:3b-instruct");
});

test("LLM-17 asks for a model when the primary has none", async ({ page }) => {
  await page.goto("/configuracoes");
  await page.getByLabel("Provedor Principal").selectOption("ollama");
  await page.getByLabel("Modelo Principal").fill("");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("status")).toHaveText("Escolha um modelo.");
});
