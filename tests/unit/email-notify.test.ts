import { beforeEach, describe, expect, test, vi } from "vitest";
import { appLog, container, dismissal, emailNotification, releaseAnalysis, updateEvent, type Db } from "@/lib/db";
import { saveEmailSettings, type EmailConfig, type EmailMode } from "@/lib/email-settings";
import type { EmailContent } from "@/lib/email-template";
import type { SendMail } from "@/lib/mail";
import { dispatchEmails, MAX_ATTEMPTS, RETRY_DELAY_MS } from "@/runner/email";
import { addContainer, tempDb } from "../helpers/db";

const mail = vi.hoisted(() => ({ transports: 0, options: [] as unknown[], sent: [] as Record<string, unknown>[], closed: 0 }));
vi.mock("nodemailer", () => ({
  createTransport: (options: unknown) => {
    mail.transports++;
    mail.options.push(options);
    return {
      sendMail: async (message: Record<string, unknown>) => { mail.sent.push(message); },
      close: () => { mail.closed++; },
    };
  },
}));

const T0 = new Date("2026-12-30T15:00:00Z");
const T1 = new Date(T0.getTime() + 1_000);
const T2 = new Date(T0.getTime() + 2_000);
const T3 = new Date(T0.getTime() + 3_000);

const base = {
  mode: "security" as EmailMode,
  host: "smtp.exemplo.com",
  port: 587,
  security: "starttls" as const,
  user: "avisos@exemplo.com",
  password: "segredo-email",
  senderName: "Diun Dashboard",
  senderEmail: "avisos@exemplo.com",
  recipients: ["guilherme@pm.me", "alertas@exemplo.com"],
};

type Setup = {
  saveAt?: Date;
  eventAt?: Date | null;
  analysis?: Partial<typeof releaseAnalysis.$inferInsert> | null;
  recipients?: string[];
};

function setup(mode: EmailMode, o: Setup = {}): Db {
  const db = tempDb();
  const result = saveEmailSettings(db, { ...base, mode, recipients: o.recipients ?? base.recipients }, o.saveAt ?? T0);
  if (!result.ok) throw new Error(result.message);
  addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", tagKind: "fixed", tag: "v3.4.2", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich" });
  if (o.eventAt !== null) {
    db.insert(updateEvent).values({
      receivedAt: o.eventAt ?? T1, status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:new", candidateVersion: "v3.5.0",
    }).run();
  }
  if (o.analysis) {
    db.insert(releaseAnalysis).values({
      notesRepo: "immich-app/immich", fromVersion: "v3.4.2", toVersion: "v3.5.0", verdict: "safe", summary: "Resumo da análise.",
      excerpt: null, security: false, securityExcerpt: null, analysedAt: T2, ...o.analysis,
    }).run();
  }
  return db;
}

type Sent = { config: EmailConfig; recipient: string; content: EmailContent };
function recorder(fail?: (call: Sent, n: number) => unknown) {
  const calls: Sent[] = [];
  const send: SendMail = async (config, recipient, content) => {
    const call = { config, recipient, content };
    calls.push(call);
    const error = fail?.(call, calls.length);
    if (error) throw error;
  };
  return { calls, send };
}

const notices = (db: Db) => db.select().from(emailNotification).all();

describe("notification dispatch", () => {
  test("security mode sends one individual e-mail per recipient when the analysis marks a security fix, then never repeats it", async () => {
    const db = setup("security", { analysis: { security: true, securityExcerpt: "Fixes CVE-2026-1." } });
    const r = recorder();
    const first = await dispatchEmails(db, r.send, T3);
    expect(first).toEqual({ queued: 2, sent: 2, failed: 0, cancelled: 0 });
    expect(r.calls.map((c) => c.recipient).sort()).toEqual(["alertas@exemplo.com", "guilherme@pm.me"]);
    for (const call of r.calls) {
      expect(call.config).toMatchObject({ host: "smtp.exemplo.com", port: 587, security: "starttls", user: "avisos@exemplo.com", password: "segredo-email" });
      expect(call.content.subject).toBe("Correção de segurança em Immich (v3.4.2 → v3.5.0)");
      expect(call.content.html).toContain("Fixes CVE-2026-1.");
      expect(call.content.text).not.toContain("guilherme@pm.me");
      expect(call.content.text).not.toContain("alertas@exemplo.com");
    }
    expect(notices(db)).toMatchObject([
      { recipient: "guilherme@pm.me", mode: "security", container: "immich_server", host: "init01", status: "sent", attempts: 1 },
      { recipient: "alertas@exemplo.com", mode: "security", container: "immich_server", host: "init01", status: "sent", attempts: 1 },
    ]);
    expect(notices(db).every((n) => n.sentAt?.getTime() === T3.getTime())).toBe(true);
    const second = await dispatchEmails(db, r.send, new Date(T3.getTime() + 60_000));
    expect(second).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(r.calls).toHaveLength(2);
  });

  test("security mode waits for a matching analysis and ignores safe or absent analyses", async () => {
    const absent = setup("security", { analysis: null });
    expect(await dispatchEmails(absent, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    const safe = setup("security", { analysis: { security: false } });
    expect(await dispatchEmails(safe, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    const unknown = setup("security", { analysis: { verdict: "unknown", reason: "fetch_failed", security: null } });
    expect(await dispatchEmails(unknown, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("breaking mode sends only for a breaking verdict, with the excerpt and orange subject", async () => {
    const db = setup("breaking", { analysis: { verdict: "breaking", excerpt: "DB_HOSTNAME was renamed.", security: true, securityExcerpt: "Fixes CVE-1." } });
    const r = recorder();
    expect(await dispatchEmails(db, r.send, T3)).toMatchObject({ queued: 2, sent: 2 });
    expect(r.calls[0].content.subject).toBe("Breaking change em Immich (v3.4.2 → v3.5.0)");
    expect(r.calls[0].content.html).toContain("DB_HOSTNAME was renamed.");
    expect(r.calls[0].content.html).toContain("Breaking change");
    expect(notices(db).every((n) => n.mode === "breaking")).toBe(true);
    const safe = setup("breaking", { analysis: { verdict: "safe", security: true, securityExcerpt: "Fixes CVE-1." } });
    expect(await dispatchEmails(safe, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("all mode sends for any new update, even before the analysis, and includes the summary once it exists", async () => {
    const early = setup("all", { analysis: null });
    const a = recorder();
    expect(await dispatchEmails(early, a.send, T3)).toMatchObject({ queued: 2, sent: 2 });
    expect(a.calls[0].content.subject).toBe("Nova atualização: Immich (v3.4.2 → v3.5.0)");
    expect(a.calls[0].content.html).toContain("ainda está em andamento");
    const ready = setup("all", { analysis: { summary: "Resumo pronto da análise." } });
    const b = recorder();
    expect(await dispatchEmails(ready, b.send, T3)).toMatchObject({ queued: 2, sent: 2 });
    expect(b.calls[0].content.html).toContain("Resumo pronto da análise.");
    expect(b.calls[0].content.html).not.toContain("ainda está em andamento");
  });

  test("updates older than the last save are skipped, including after saving again", async () => {
    const old = setup("all", { saveAt: T0, eventAt: new Date(T0.getTime() - 1) });
    expect(await dispatchEmails(old, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    const same = setup("all", { saveAt: T0, eventAt: T0 });
    expect(await dispatchEmails(same, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    const resaved = setup("all");
    saveEmailSettings(resaved, { ...base, mode: "all" }, T2);
    expect(await dispatchEmails(resaved, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("the gate is when the update arrived, not when its analysis finished", async () => {
    const fresh = setup("security", { eventAt: T1, analysis: { security: true, securityExcerpt: "Fixes CVE-1.", analysedAt: new Date(T0.getTime() - 1_000) } });
    expect(await dispatchEmails(fresh, recorder().send, T3)).toMatchObject({ queued: 2, sent: 2 });
    const old = setup("security", { eventAt: new Date(T0.getTime() - 1_000), analysis: { security: true, securityExcerpt: "Fixes CVE-1.", analysedAt: T2 } });
    expect(await dispatchEmails(old, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("floating tags use the new digest event to qualify and de-duplicate", async () => {
    const db = tempDb();
    saveEmailSettings(db, { ...base, mode: "all", recipients: ["guilherme@pm.me"] }, T0);
    addContainer(db, { name: "gluetun", repo: "qmcgaw/gluetun", project: "vpn", tag: "latest", tagKind: "floating", version: "3.41.4", digest: "sha256:1111111111111111" });
    db.insert(updateEvent).values({ receivedAt: T0, status: "update", image: "docker.io/qmcgaw/gluetun:latest", digest: "sha256:2222222222222222" }).run();
    expect(await dispatchEmails(db, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    db.update(updateEvent).set({ receivedAt: T1 }).run();
    const r = recorder();
    expect(await dispatchEmails(db, r.send, T3)).toEqual({ queued: 1, sent: 1, failed: 0, cancelled: 0 });
    expect(r.calls[0].content.subject).toBe("Nova atualização: Gluetun (3.41.4 → latest)");
    expect(notices(db)).toMatchObject([{ container: "gluetun", status: "sent" }]);
  });

  test("notice-only services and dismissed versions do not trigger a notice", async () => {
    const noticeOnly = setup("all");
    noticeOnly.update(container).set({ updatable: false, notUpdatableReason: "database" }).run();
    expect(await dispatchEmails(noticeOnly, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    const dismissed = setup("all");
    dismissed.insert(dismissal).values({ unitKey: "immich/immich-app/immich", toVersion: "v3.5.0", dismissedBy: "a@b.c", dismissedAt: T3 }).run();
    expect(await dispatchEmails(dismissed, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("a failed delivery stays pending, retries after the backoff, then succeeds without queuing twice", async () => {
    const db = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    let fail = true;
    const r = recorder(() => (fail ? Object.assign(new Error("conexão recusada com segredo-email"), { code: "ECONNECTION" }) : null));
    const first = await dispatchEmails(db, r.send, T3);
    expect(first).toEqual({ queued: 1, sent: 0, failed: 1, cancelled: 0 });
    expect(notices(db)).toMatchObject([{ status: "pending", attempts: 1, nextAttemptAt: new Date(T3.getTime() + RETRY_DELAY_MS), sentAt: null }]);
    expect(notices(db)[0].lastError).toContain("connection");
    expect(notices(db)[0].lastError).not.toContain("segredo-email");
    const logs = db.select().from(appLog).all();
    expect(logs.some((l) => l.area === "email" && l.level === "error")).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("segredo-email");
    fail = false;
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS - 1))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS))).toMatchObject({ queued: 0, sent: 1, failed: 0 });
    expect(notices(db)).toMatchObject([{ status: "sent", attempts: 2, nextAttemptAt: null }]);
    expect(r.calls).toHaveLength(2);
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS + 60_000))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(r.calls).toHaveLength(2);
  });

  test("delivery gives up after the attempt limit and keeps the row for de-duplication", async () => {
    const db = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    const fail = Object.assign(new Error("auth failed"), { code: "EAUTH" });
    const r = recorder(() => fail);
    await dispatchEmails(db, r.send, T3);
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS))).toMatchObject({ failed: 1 });
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS * 3))).toMatchObject({ failed: 1 });
    expect(r.calls).toHaveLength(MAX_ATTEMPTS);
    expect(notices(db)).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS, nextAttemptAt: null }]);
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + 86_400_000))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(r.calls).toHaveLength(MAX_ATTEMPTS);
  });

  test("removing a recipient cancels only their pending rows; the remaining recipient still gets the queued notice", async () => {
    const db = setup("all", { analysis: null });
    const fail = Object.assign(new Error("550 mailbox unavailable"), { code: "EENVELOPE", responseCode: 550 });
    const r = recorder((call, n) => (n <= 2 ? fail : null));
    expect(await dispatchEmails(db, r.send, T3)).toMatchObject({ queued: 2, failed: 2 });
    saveEmailSettings(db, { ...base, mode: "all", recipients: ["guilherme@pm.me"] }, new Date(T3.getTime() + 1_000));
    const later = new Date(T3.getTime() + RETRY_DELAY_MS + 2_000);
    expect(await dispatchEmails(db, r.send, later)).toMatchObject({ queued: 0, sent: 1, failed: 0, cancelled: 1 });
    expect(r.calls.slice(2).map((c) => c.recipient)).toEqual(["guilherme@pm.me"]);
    expect(notices(db)).toMatchObject([{ recipient: "guilherme@pm.me", status: "sent" }]);
  });

  test("a pending notice is cancelled when the update is no longer pending", async () => {
    const db = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    const r = recorder(() => Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
    expect(await dispatchEmails(db, r.send, T3)).toMatchObject({ failed: 1 });
    // the container now runs the compared version; the candidate leaves the board
    db.update(container).set({ version: "v3.5.0" }).run();
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS + 1))).toMatchObject({ queued: 0, sent: 0, cancelled: 1 });
    expect(notices(db)).toEqual([]);
    expect(r.calls).toHaveLength(1);
  });

  test("retry backoff grows after each failed attempt", async () => {
    const db = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    const r = recorder(() => Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
    await dispatchEmails(db, r.send, T3);
    expect(notices(db)[0]).toMatchObject({ attempts: 1, nextAttemptAt: new Date(T3.getTime() + RETRY_DELAY_MS) });
    const second = new Date(T3.getTime() + RETRY_DELAY_MS);
    await dispatchEmails(db, r.send, second);
    expect(notices(db)[0]).toMatchObject({ attempts: 2, nextAttemptAt: new Date(second.getTime() + RETRY_DELAY_MS * 2) });
  });

  test("a newer version of the same unit and another unit with the same version both queue their own notices", async () => {
    const newer = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    const one = recorder();
    expect(await dispatchEmails(newer, one.send, T3)).toMatchObject({ queued: 1, sent: 1 });
    const T4 = new Date(T3.getTime() + 1_000);
    const T5 = new Date(T3.getTime() + 2_000);
    newer.insert(updateEvent).values({ receivedAt: T4, status: "new", image: "ghcr.io/immich-app/immich-server:v3.6.0", digest: "sha256:next", candidateVersion: "v3.6.0" }).run();
    expect(await dispatchEmails(newer, one.send, T5)).toMatchObject({ queued: 1, sent: 1 });
    expect(one.calls.map((c) => c.content.subject)).toEqual([
      "Nova atualização: Immich (v3.4.2 → v3.5.0)",
      "Nova atualização: Immich (v3.4.2 → v3.6.0)",
    ]);

    const twoUnits = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    addContainer(twoUnits, { name: "sonarr", repo: "lscr.io/linuxserver/sonarr", project: "arr", tagKind: "fixed", tag: "v3.4.2", version: "v3.4.2", versionSource: "tag", notesRepo: "Sonarr/Sonarr" });
    twoUnits.insert(updateEvent).values({ receivedAt: T1, status: "new", image: "lscr.io/linuxserver/sonarr:v3.5.0", digest: "sha256:sonarr", candidateVersion: "v3.5.0" }).run();
    const both = recorder();
    expect(await dispatchEmails(twoUnits, both.send, T3)).toEqual({ queued: 2, sent: 2, failed: 0, cancelled: 0 });
    expect(both.calls.map((c) => c.content.subject).sort()).toEqual([
      "Nova atualização: Immich (v3.4.2 → v3.5.0)",
      "Nova atualização: Sonarr (v3.4.2 → v3.5.0)",
    ]);
  });

  test("candidate arrival ignores same-tag notices that are not new or were superseded", async () => {
    const statusDb = setup("all", { recipients: ["guilherme@pm.me"], eventAt: new Date(T0.getTime() - 1_000), analysis: null });
    statusDb.insert(updateEvent).values({ receivedAt: T1, status: "update", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:other", candidateVersion: "v3.5.0" }).run();
    expect(await dispatchEmails(statusDb, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });

    const supersededDb = tempDb();
    saveEmailSettings(supersededDb, { ...base, mode: "all", recipients: ["guilherme@pm.me"] }, T0);
    addContainer(supersededDb, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", tagKind: "fixed", tag: "v3.4.2", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich" });
    const old = supersededDb.insert(updateEvent).values({ receivedAt: new Date(T0.getTime() - 2_000), status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:old", candidateVersion: "v3.5.0" }).returning().all()[0];
    supersededDb.insert(updateEvent).values({ receivedAt: T1, status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:newer", candidateVersion: "v3.5.0", supersededBy: old.id }).run();
    expect(await dispatchEmails(supersededDb, recorder().send, T3)).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
  });

  test("recipient case changes never duplicate a notice for the same update", async () => {
    const db = tempDb();
    saveEmailSettings(db, { ...base, mode: "all", recipients: ["User@Example.com"] }, T0);
    addContainer(db, { name: "immich_server", repo: "ghcr.io/immich-app/immich-server", project: "immich", tagKind: "fixed", tag: "v3.4.2", version: "v3.4.2", versionSource: "tag", notesRepo: "immich-app/immich" });
    db.insert(updateEvent).values({ receivedAt: T1, status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:aaa", candidateVersion: "v3.5.0" }).run();
    const r = recorder();
    expect(await dispatchEmails(db, r.send, T2)).toMatchObject({ queued: 1, sent: 1 });
    saveEmailSettings(db, { ...base, mode: "all", recipients: ["user@example.com"] }, T3);
    db.insert(updateEvent).values({ receivedAt: new Date(T3.getTime() + 1_000), status: "new", image: "ghcr.io/immich-app/immich-server:v3.5.0", digest: "sha256:bbb", candidateVersion: "v3.5.0" }).run();
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + 2_000))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(r.calls).toHaveLength(1);
  });

  test("one failed recipient does not stop the other recipients in the same turn", async () => {
    const db = setup("all", { analysis: null });
    const attempted: string[] = [];
    const send: SendMail = async (_config, recipient) => {
      attempted.push(recipient);
      if (recipient === "guilherme@pm.me") throw Object.assign(new Error("550 mailbox unavailable"), { code: "EENVELOPE", responseCode: 550 });
    };
    expect(await dispatchEmails(db, send, T3)).toEqual({ queued: 2, sent: 1, failed: 1, cancelled: 0 });
    expect(attempted.sort()).toEqual(["alertas@exemplo.com", "guilherme@pm.me"]);
  });

  test("a dead server aborts the round after one connection/auth attempt and defers every other recipient", async () => {
    for (const error of [
      Object.assign(new Error("connect ECONNREFUSED smtp.exemplo.com:587"), { code: "ECONNECTION" }),
      Object.assign(new Error("535 authentication failed"), { code: "EAUTH", responseCode: 535 }),
    ]) {
      const recipients = Array.from({ length: 20 }, (_, i) => `user${i}@exemplo.com`);
      const db = setup("all", { recipients, analysis: null });
      const r = recorder(() => error);
      expect(await dispatchEmails(db, r.send, T3)).toEqual({ queued: 20, sent: 0, failed: 1, cancelled: 0 });
      expect(r.calls).toHaveLength(1);
      const rows = notices(db);
      expect(rows).toHaveLength(20);
      const due = new Date(T3.getTime() + RETRY_DELAY_MS);
      expect(rows.find((n) => n.recipient === "user0@exemplo.com")).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: due });
      for (const rest of rows.filter((n) => n.recipient !== "user0@exemplo.com")) {
        expect(rest).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: due });
      }
      expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + 1_000))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
      expect(r.calls).toHaveLength(1);
    }
  });

  test("the round has a total time budget: an aborted send fails the notice and defers the rest", async () => {
    const db = setup("all", { analysis: null });
    let aborts = 0;
    const sent: string[] = [];
    const send: SendMail = async (_config, recipient, _content, signal) => {
      sent.push(recipient);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 2_000);
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          aborts++;
          reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError", code: "EABORT" }));
        }, { once: true });
      });
    };
    const started = Date.now();
    const result = await dispatchEmails(db, send, T3, { budgetMs: 30 });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(result).toEqual({ queued: 2, sent: 0, failed: 1, cancelled: 0 });
    expect(sent).toEqual(["guilherme@pm.me"]);
    expect(aborts).toBe(1);
    const due = new Date(T3.getTime() + RETRY_DELAY_MS);
    const rows = notices(db);
    expect(rows.find((n) => n.recipient === "guilherme@pm.me")).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: due });
    expect(rows.find((n) => n.recipient === "alertas@exemplo.com")).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: due });
    expect(db.select().from(appLog).all().some((l) => l.area === "email" && l.message.includes("servidor SMTP não respondeu a tempo"))).toBe(true);
  });

  test("changing the saved filter discards pending notices from the old filter", async () => {
    const db = setup("all", { recipients: ["guilherme@pm.me"], analysis: null });
    await dispatchEmails(db, recorder(() => Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })).send, T3);
    expect(notices(db)).toMatchObject([{ status: "pending", attempts: 1 }]);
    saveEmailSettings(db, { ...base, mode: "security", recipients: ["guilherme@pm.me"] }, new Date(T3.getTime() + 1_000));
    expect(notices(db)).toEqual([]);
    const r = recorder();
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS + 2_000))).toEqual({ queued: 0, sent: 0, failed: 0, cancelled: 0 });
    expect(r.calls).toEqual([]);
  });

  test("a pending notice is cancelled when the analysis stops matching the saved filter", async () => {
    const db = setup("security", { recipients: ["guilherme@pm.me"], analysis: { security: true, securityExcerpt: "Fixes CVE-1." } });
    await dispatchEmails(db, recorder(() => Object.assign(new Error("auth"), { code: "EAUTH" })).send, T3);
    expect(notices(db)).toMatchObject([{ status: "pending", attempts: 1 }]);
    db.update(releaseAnalysis).set({ security: false, securityExcerpt: null }).run();
    const r = recorder();
    expect(await dispatchEmails(db, r.send, new Date(T3.getTime() + RETRY_DELAY_MS + 1))).toMatchObject({ queued: 0, sent: 0, cancelled: 1 });
    expect(notices(db)).toEqual([]);
    expect(r.calls).toEqual([]);
  });

  test("the default runner path reuses one pooled transport for the round and closes it", async () => {
    mail.transports = 0;
    mail.options = [];
    mail.sent = [];
    mail.closed = 0;
    const db = setup("all", { analysis: null });
    expect(await dispatchEmails(db, undefined, T3)).toEqual({ queued: 2, sent: 2, failed: 0, cancelled: 0 });
    expect(mail.transports).toBe(1);
    expect(mail.options[0]).toMatchObject({ pool: true, maxConnections: 4 });
    expect(mail.sent.map((m) => m.to).sort()).toEqual(["alertas@exemplo.com", "guilherme@pm.me"]);
    expect(mail.closed).toBe(1);
  });
});
