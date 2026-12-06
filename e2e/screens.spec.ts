import { writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { container, host, releaseAnalysis, updateEvent, updateRequest } from "../src/lib/db";
import { E2E_ENV } from "./env";
import { fixtureDb, resetFixture } from "./fixture";

// Saves the pictures the plan's captures are judged against: SCREENS=1 npx playwright test e2e/screens.spec.ts
test.skip(!process.env.SCREENS, "only when saving the pictures of the captures");
test.use({ viewport: { width: 1200, height: 854 }, deviceScaleFactor: 1 });

const OUT = ".specs/features/notes-rollback-remote-host/captures";
const DAY = 86_400_000;
const rel = (...t: string[]) => JSON.stringify(t);

type C = Partial<typeof container.$inferInsert> & { name: string; repo: string };
function put(containers: C[], events: [string, string, number, string?][], analyses: Partial<typeof releaseAnalysis.$inferInsert>[]) {
  resetFixture({ empty: true });
  const db = fixtureDb();
  db.delete(updateRequest).run(); db.delete(updateEvent).run(); db.delete(releaseAnalysis).run(); db.delete(container).run();
  db.insert(container).values(containers.map((c) => ({ image: `${c.repo}:${c.tag ?? "latest"}`, tag: "latest", tagKind: "floating", updatable: true, refreshedAt: new Date(), digest: "sha256:old", ...c }))).run();
  db.insert(updateEvent).values(events.map(([image, digest, ago, status]) => ({ image, digest, receivedAt: new Date(Date.now() - ago * DAY), status: status ?? "update" }))).run();
  db.insert(releaseAnalysis).values(analyses.map((a) => ({ verdict: "safe", analysedAt: new Date(), ...a })) as never).run();
  return db;
}

/** The rows of the pending card without its header, as the capture draws them. */
async function rows(page: Page): Promise<Locator> {
  return page.locator("section", { hasText: "ordenado por dias de atraso" }).locator("> div:not(:first-child)");
}
async function shotRows(page: Page): Promise<Buffer> {
  const items = await rows(page);
  const first = (await items.first().boundingBox())!;
  const last = (await items.last().boundingBox())!;
  const section = (await page.locator("section", { hasText: "ordenado por dias de atraso" }).boundingBox())!;
  return page.screenshot({ fullPage: true, clip: { x: section.x, y: first.y, width: section.width, height: last.y + last.height - first.y } });
}
async function stack(page: Page, name: string, shots: Buffer[]) {
  const html = `<body style="margin:0;background:#f7f7f8;width:1200px;padding:40px 0;display:flex;flex-direction:column;gap:32px;align-items:center">${shots.map((b) => `<img src="data:image/png;base64,${b.toString("base64")}" style="border:1px solid #e4e5e9;border-radius:14px;display:block"/>`).join("")}</body>`;
  await page.setContent(html);
  await page.screenshot({ path: join(OUT, `${name}.running.png`), fullPage: true });
}

test("notes-panel", async ({ page }) => {
  put(
    [
      { name: "gluetun", repo: "qmcgaw/gluetun", tag: "v3.40.0", tagKind: "fixed", version: "v3.40.0", notesRepo: "qdm12/gluetun", project: "vpn-stack", composeService: "gluetun", projectDir: "/h/vpn" },
      { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tag: "v1.118.2", tagKind: "fixed", version: "v1.118.2", notesRepo: "immich-app/immich", project: "photos-stack", composeService: "immich", projectDir: "/h/photos" },
      { name: "sonarr", repo: "lscr.io/linuxserver/sonarr", tag: "latest", version: "4.0.20.3014-ls7", notesRepo: "Sonarr/Sonarr", project: "arr-stack", composeService: "sonarr", projectDir: "/h/arr" },
    ],
    [["qmcgaw/gluetun:v3.41.1", "g", 22, "new"], ["ghcr.io/immich-app/immich-server:v1.119.0", "i", 5, "new"], ["lscr.io/linuxserver/sonarr:latest", "s", 4]],
    [
      { notesRepo: "qdm12/gluetun", fromVersion: "v3.40.0", toVersion: "v3.41.1", summary: "Correções de conexão OpenVPN e atualização do Go. Nada para ajustar.", releases: rel("v3.41.1", "v3.41.0") },
      { notesRepo: "immich-app/immich", fromVersion: "v1.118.2", toVersion: "v1.119.0", verdict: "breaking", excerpt: "Upload location moved to /data/upload; update your volume mapping before upgrading.", summary: "Esta versão move a pasta de uploads para /data/upload e roda uma migração do banco na primeira inicialização, então o app fica indisponível por alguns minutos. Também corrige o player de vídeo e a busca por pessoas.", releases: rel("v1.119.0", "v1.118.3") },
      { notesRepo: "Sonarr/Sonarr", fromVersion: "4.0.20.3014-ls7", toVersion: "digest:s", verdict: "unknown", reason: "prerelease_only", releases: "[]" },
    ],
  );
  await page.goto("/");
  await page.locator("[data-container=immich_server]").getByTestId("row-chevron").click();
  await page.locator("[data-container=sonarr]").getByTestId("row-chevron").click();
  writeFileSync(join(OUT, "notes-panel.running.png"), await shotRows(page));
});

test("security-mark", async ({ page }) => {
  put(
    [
      { name: "gluetun", repo: "qmcgaw/gluetun", tag: "v3.40.0", tagKind: "fixed", version: "v3.40.0", notesRepo: "qdm12/gluetun", project: "vpn-stack", composeService: "gluetun", projectDir: "/h/vpn" },
      { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", tag: "v1.118.2", tagKind: "fixed", version: "v1.118.2", notesRepo: "immich-app/immich", project: "photos-stack", composeService: "immich", projectDir: "/h/photos" },
      { name: "sonarr", repo: "lscr.io/linuxserver/sonarr", tag: "4.0.20.3014-ls7", tagKind: "fixed", version: "4.0.20.3014-ls7", notesRepo: "Sonarr/Sonarr", project: "arr-stack", composeService: "sonarr", projectDir: "/h/arr" },
    ],
    [["qmcgaw/gluetun:v3.41.1", "g", 22, "new"], ["ghcr.io/immich-app/immich-server:v1.119.0", "i", 5, "new"], ["lscr.io/linuxserver/sonarr:4.0.21-ls1", "s", 4, "new"]],
    [
      { notesRepo: "qdm12/gluetun", fromVersion: "v3.40.0", toVersion: "v3.41.1", summary: "Atualização sem ação manual. Corrige uma falha na verificação de certificados do cliente OpenVPN e atualiza o Go. Vale atualizar logo.", security: true, securityExcerpt: "Fixes CVE-2026-1182: TLS certificate verification could be skipped on reconnect.", releases: rel("v3.41.1", "v3.41.0") },
      { notesRepo: "immich-app/immich", fromVersion: "v1.118.2", toVersion: "v1.119.0", verdict: "breaking", excerpt: "Upload location moved to /data/upload; update your volume mapping before upgrading.", summary: "Corrige um acesso indevido a álbuns compartilhados por link expirado. Também move a pasta de uploads para /data/upload e roda uma migração do banco na primeira inicialização.", security: true, securityExcerpt: "Security: expired shared links no longer grant access to album assets.", releases: rel("v1.119.0", "v1.118.3") },
      { notesRepo: "Sonarr/Sonarr", fromVersion: "4.0.20.3014-ls7", toVersion: "4.0.21-ls1", summary: "Correções de interface e do agendador de downloads.", security: false, releases: rel("4.0.21") },
    ],
  );
  await page.goto("/");
  await page.locator("[data-container=gluetun]").getByTestId("row-chevron").click();
  await page.locator("[data-container=immich_server]").getByTestId("row-chevron").click();
  writeFileSync(join(OUT, "security-mark.running.png"), await shotRows(page));
});

function bookorbitHistory() {
  resetFixture({ empty: true });
  const db = fixtureDb();
  db.delete(updateRequest).run(); db.delete(releaseAnalysis).run(); db.delete(updateEvent).run(); db.delete(container).run();
  const c = (name: string, repo: string, o: Partial<typeof container.$inferInsert> = {}) => ({ name, repo, image: `${repo}:latest`, tag: "latest", tagKind: "floating", updatable: true, refreshedAt: new Date(), project: name, projectDir: `/h/${name}`, composeService: name, ...o });
  db.insert(container).values([c("bookorbit", "ghcr.io/bookorbit/bookorbit", { tag: "v3.12.0", tagKind: "fixed", version: "v3.12.0", notesRepo: "bookorbit/bookorbit" }), c("streamystats", "ghcr.io/fredrikburmester/streamystats-nextjs", { notesRepo: "fredrikburmester/streamystats" }), c("gluetun", "qmcgaw/gluetun", { notesRepo: "qdm12/gluetun" })]).run();
  const at = (d: number, h: number, m: number) => { const x = new Date(Date.now() - d * DAY); x.setHours(h, m, 0, 0); return x; };
  const row = (container: string, when: Date, x: Partial<typeof updateRequest.$inferInsert>) => ({ container, status: "done", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: when, finishedAt: when, ...x });
  // oldest first: "Histórico" lists newest first by id
  db.insert(updateRequest).values([
    row("gluetun", at(4, 18, 30), { outcome: "rolled_back", fromVersion: "v3.40.0", targetVersion: "v3.41.0", detail: "A nova imagem falhou no health check; a versão anterior está rodando." }),
    row("bookorbit", at(3, 9, 2), { outcome: "updated", fromVersion: "v3.10.0", targetVersion: "v3.11.0", backup: "/b/bookorbit-app-20261203-090211.tar.gz" }),
    row("streamystats", at(2, 11, 40), { outcome: "updated", fromVersion: "2", targetVersion: "latest", backup: "/b/streamystats-20261204-114012.tar.gz", previous: JSON.stringify({ images: { a: "y" }, tag: null }), rollbackReady: false }),
    row("bookorbit", at(0, 11, 19), { outcome: "updated", fromVersion: "v3.11.0", targetVersion: "v3.12.0", backup: "/b/bookorbit-app-20261206-111948.tar.gz", previous: JSON.stringify({ images: { a: "x" }, tag: "v3.11.0" }), rollbackReady: true }),
  ]).run();
  return db;
}
const historyCard = (page: Page) => page.locator("section").first();

test("history-rollback", async ({ page }) => {
  bookorbitHistory();
  await page.goto("/historico");
  writeFileSync(join(OUT, "history-rollback.running.png"), await historyCard(page).screenshot());
});

test("rollback-dialog", async ({ page }) => {
  bookorbitHistory();
  await page.setViewportSize({ width: 1200, height: 663 });
  await page.goto("/historico");
  await page.getByTestId("history-row").first().getByRole("button", { name: "Rollback" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: join(OUT, "rollback-dialog.running.png") });
});

test("rollback-states", async ({ page }) => {
  const db = bookorbitHistory();
  const book = db.select().from(updateRequest).all().find((r) => r.container === "bookorbit" && r.rollbackReady)!;
  // during: a rollback is running
  const running = db.insert(updateRequest).values({ container: "bookorbit", kind: "rollback", rollbackOf: book.id, status: "running", requestedBy: E2E_ENV.ADMIN_EMAIL, requestedAt: new Date(), fromVersion: "v3.12.0", targetVersion: "v3.11.0" }).returning().get();
  await page.goto("/");
  const during = await shotRows(page);
  // after: reverted, and the undone version is offered again
  db.update(updateRequest).set({ status: "done", outcome: "reverted", finishedAt: new Date(), detail: "Voltou para v3.11.0. Dados não restaurados; backup bookorbit-app-20261206-111948.tar.gz" }).where(eq(updateRequest.id, running.id)).run();
  db.update(container).set({ tag: "v3.11.0", version: "v3.11.0" }).where(eq(container.name, "bookorbit")).run();
  db.insert(updateEvent).values({ image: "ghcr.io/bookorbit/bookorbit:v3.12.0", digest: "sha256:b12", status: "new", receivedAt: new Date(Date.now() - 2 * DAY) }).run();
  db.insert(releaseAnalysis).values({ notesRepo: "bookorbit/bookorbit", fromVersion: "v3.11.0", toVersion: "v3.12.0", verdict: "safe", summary: "Correções de sincronização e novo tema escuro.", analysedAt: new Date(), releases: rel("v3.12.0") }).run();
  await page.goto("/historico");
  const afterHistory = await historyCard(page).screenshot();
  await page.goto("/");
  const after = await shotRows(page);
  await stack(page, "rollback-states", [during, afterHistory, after]);
});

test("remote-host", async ({ page }) => {
  const seed = (offline: boolean) => {
    const db = put(
      [{ host: "pc-console", name: "immich_machine_learning", repo: "ghcr.io/immich-app/immich-machine-learning", tag: "v3.4.2-cuda", tagKind: "fixed", version: "v3.4.2-cuda", notesRepo: "immich-app/immich", project: "immich_machine_learning", composeService: "immich_machine_learning", projectDir: "/h/ml" }],
      [["ghcr.io/immich-app/immich-machine-learning:v3.5.0-cuda", "m", 3, "new"]],
      [{ notesRepo: "immich-app/immich", fromVersion: "v3.4.2-cuda", toVersion: "v3.5.0-cuda", summary: "Atualiza modelos de reconhecimento facial. Nada para ajustar.", releases: rel("v3.5.0") }],
    );
    const t = new Date(); t.setHours(11, 42, 0, 0);
    db.delete(host).run();
    db.insert(host).values([{ name: "init01", reachable: true, checkedAt: new Date() }, { name: "pc-console", reachable: !offline, checkedAt: t }]).run();
  };
  seed(false);
  await page.goto("/");
  const online = await shotRows(page);
  seed(true);
  await page.goto("/");
  const offline = await shotRows(page);
  await stack(page, "remote-host", [online, offline]);
});
