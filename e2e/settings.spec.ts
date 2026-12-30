import { expect, test } from "@playwright/test";
import net from "node:net";
import { clearRequestedAt, finishClear } from "../src/lib/backups";
import { setting } from "../src/lib/db";
import { readEmailConfig } from "../src/lib/email-settings";
import { fixtureDb } from "./fixture";
import { noHorizontalScroll } from "./helpers";

/** A tiny plain-text SMTP listener on localhost for the manual test e-mail flow. */
async function fakeSmtp(opts: { rejectAuth?: boolean } = {}) {
  const messages: string[] = [];
  let rejectAuth = opts.rejectAuth ?? false;
  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "";
    let dataMode = false;
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        if (dataMode) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) break;
          messages.push(buffer.slice(0, end));
          buffer = buffer.slice(end + 5);
          dataMode = false;
          socket.write("250 OK\r\n");
        } else {
          const end = buffer.indexOf("\r\n");
          if (end === -1) break;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const cmd = line.toUpperCase();
          if (cmd.startsWith("EHLO") || cmd.startsWith("HELO")) socket.write("250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 10485760\r\n");
          else if (cmd.startsWith("AUTH")) socket.write(rejectAuth ? "535 5.7.8 Authentication failed\r\n" : "235 2.7.0 Authentication successful\r\n");
          else if (cmd.startsWith("DATA")) { dataMode = true; socket.write("354 End data with <CR><LF>.<CR><LF>\r\n"); }
          else if (cmd.startsWith("QUIT")) { socket.write("221 Bye\r\n"); socket.end(); }
          else socket.write("250 OK\r\n");
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  let closed = false;
  const close = () => closed ? Promise.resolve() : new Promise<void>((resolve) => { closed = true; server.close(() => resolve()); });
  return { port, messages, close, setRejectAuth: (v: boolean) => { rejectAuth = v; } };
}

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

test("saves the SMTP settings, validates recipients and sends the test e-mails", async ({ page }) => {
  const smtp = await fakeSmtp();
  try {
    await page.goto("/configuracoes");
    await expect(page.getByRole("heading", { name: "Avisar sobre" })).toBeVisible();
    await expect(page.getByText("Não configurado")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar e-mail de teste" })).toBeDisabled();

    await page.getByRole("radio", { name: "Todas as atualizações" }).check();
    await page.getByLabel("Servidor", { exact: true }).fill("127.0.0.1");
    await page.getByLabel("Porta", { exact: true }).fill(String(smtp.port));
    await page.getByLabel("Segurança", { exact: true }).selectOption("none");
    await page.getByLabel("E-mail do remetente", { exact: true }).fill("avisos@exemplo.com");

    await page.getByLabel("Novo destinatário").fill("guilherme@");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(page.getByText("Digite um e-mail válido.")).toBeVisible();

    await page.getByLabel("Novo destinatário").fill("guilherme@pm.me");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await page.getByLabel("Novo destinatário").fill("GUILHERME@pm.me");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(page.getByText("Este e-mail já está cadastrado.")).toBeVisible();
    await page.getByLabel("Novo destinatário").fill("alertas@exemplo.com");
    await page.getByLabel("Novo destinatário").press("Enter");
    await expect(page.getByRole("button", { name: "Remover alertas@exemplo.com" })).toBeVisible();

    await page.getByRole("button", { name: "Salvar configuração de e-mail" }).click();
    await expect(page.getByRole("status")).toHaveText("Configuração salva.");
    await expect(page.getByText("Ativo", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Nome do remetente", { exact: true })).toHaveValue("Diun Dashboard");

    await page.getByRole("button", { name: "Enviar e-mail de teste" }).click();
    await expect(page.getByText("Teste enviado para 2 destinatários.")).toBeVisible();
    expect(smtp.messages).toHaveLength(2);
    for (const message of smtp.messages) {
      expect(message).toContain("Teste de envio");
      expect(message.split("guilherme@pm.me").length + message.split("alertas@exemplo.com").length).toBe(3);
    }
    await page.screenshot({ path: "test-results/email-settings-desktop.png", fullPage: true });

    await page.reload();
    await expect(page.getByLabel("Servidor", { exact: true })).toHaveValue("127.0.0.1");
    await expect(page.getByRole("radio", { name: "Todas as atualizações" })).toBeChecked();
    await expect(page.getByRole("button", { name: "Remover alertas@exemplo.com" })).toBeVisible();
    await expect(page.getByText("Teste enviado para 2 destinatários.")).toBeVisible();

    await smtp.close();
    await page.getByRole("radio", { name: "Só breaking changes" }).check();
    await page.getByRole("button", { name: "Salvar configuração de e-mail" }).click();
    await expect(page.getByRole("status")).toHaveText("Configuração salva.");
    await page.getByRole("button", { name: "Enviar e-mail de teste" }).click();
    await expect(page.getByText("Não foi possível conectar ao servidor SMTP.")).toBeVisible();
    await expect(page.getByText("Falha no teste", { exact: true }).first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain("segredo");

    await page.setViewportSize({ width: 390, height: 844 });
    await noHorizontalScroll(page);
    await page.screenshot({ path: "test-results/email-settings-phone.png", fullPage: true });
  } finally {
    await smtp.close();
  }
});

test("handles dirty state, password reveal, auth failure, reload and blank password retention", async ({ page }) => {
  const smtp = await fakeSmtp({ rejectAuth: true });
  try {
    const db = fixtureDb();
    db.delete(setting).run();
    await page.goto("/configuracoes");
    await expect(page.getByText("Não configurado")).toBeVisible();
    await page.getByRole("radio", { name: "Todas as atualizações" }).check();
    await page.getByLabel("Servidor", { exact: true }).fill("127.0.0.1");
    await page.getByLabel("Porta", { exact: true }).fill(String(smtp.port));
    await page.getByLabel("Segurança", { exact: true }).selectOption("none");
    await page.getByLabel("Usuário", { exact: true }).fill("avisos@exemplo.com");
    await page.getByLabel("Senha", { exact: true }).fill("senha-secreta-123");
    await page.getByLabel("E-mail do remetente", { exact: true }).fill("avisos@exemplo.com");
    await page.getByLabel("Novo destinatário").fill("guilherme@pm.me");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await page.getByRole("button", { name: "Salvar configuração de e-mail" }).click();
    await expect(page.getByRole("status")).toHaveText("Configuração salva.");
    const password = page.getByLabel("Senha", { exact: true });
    await expect(password).toHaveValue("");
    await expect(page.getByText("Senha salva. Deixe em branco para manter.")).toBeVisible();
    const testButton = page.getByRole("button", { name: "Enviar e-mail de teste" });
    await expect(testButton).toBeEnabled();

    await password.fill("outra-senha");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Mostrar senha" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("outra-senha");
    await page.getByRole("button", { name: "Ocultar senha" }).click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(page.getByText("Salve para testar as alterações.")).toBeVisible();
    await expect(testButton).toBeDisabled();
    await password.fill("");
    await expect(testButton).toBeEnabled();

    await testButton.click();
    await expect(page.getByText("O servidor recusou a autenticação.")).toBeVisible();
    await expect(page.getByText("O servidor recusou esta senha.")).toBeVisible();
    await expect(page.getByText("Falha no teste", { exact: true }).first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain("senha-secreta-123");

    await page.reload();
    await expect(page.getByText("O servidor recusou a autenticação.")).toBeVisible();
    await expect(page.getByText("O servidor recusou esta senha.")).toBeVisible();
    await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Usuário", { exact: true })).toHaveValue("avisos@exemplo.com");

    await page.getByRole("radio", { name: "Só breaking changes" }).check();
    await page.getByRole("button", { name: "Salvar configuração de e-mail" }).click();
    await expect(page.getByRole("status")).toHaveText("Configuração salva.");
    expect(readEmailConfig(db)).toMatchObject({ mode: "breaking", user: "avisos@exemplo.com", password: "senha-secreta-123" });
    await expect(page.getByText("Falha no teste", { exact: true })).toHaveCount(0);
    await expect(page.getByText("O servidor recusou a autenticação.")).toHaveCount(0);

    await page.getByRole("radio", { name: "Só breaking changes" }).focus();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("radio", { name: "Só correções de segurança" })).toBeChecked();
    await expect(testButton).toBeDisabled();
  } finally {
    await smtp.close();
  }
});
