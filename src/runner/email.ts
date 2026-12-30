import { eq } from "drizzle-orm";
import { emailNotification, updateEvent, type Db } from "@/lib/db";
import type { UnitRow } from "@/lib/candidates";
import { readEmailConfig, type EmailConfig, type EmailMode } from "@/lib/email-settings";
import { buildNotificationEmail, dashboardUrl, type EmailAnalysis } from "@/lib/email-template";
import { logEvent } from "@/lib/logs";
import { classifyMailError, mailErrorDetail, sendMail, type SendMail } from "@/lib/mail";
import { loadBoard } from "@/server/board";
import { splitImage } from "@/lib/versions";

export const MAX_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 5 * 60_000;
const MODE_LABEL: Record<EmailMode, string> = { all: "todas as atualizações", security: "correção de segurança", breaking: "breaking change" };

export type DispatchSummary = { queued: number; sent: number; failed: number; cancelled: number };

const updateKey = (row: UnitRow) => `${row.key}\u0000${row.candidate.toVersion}`;

/** When the candidate represented by this row first arrived (or the latest event for the same target). */
function candidateAt(row: UnitRow, events: ReturnType<typeof loadEvents>): number | null {
  const c = row.primary;
  if (c.tagKind === "fixed") {
    const tag = row.candidate.toVersion;
    const matching = events.filter((e) => e.status === "new" && e.supersededBy == null && splitImage(e.image).repo === c.repo && splitImage(e.image).tag === tag);
    return matching.length ? Math.max(...matching.map((e) => e.receivedAt.getTime())) : null;
  }
  if (c.tagKind === "floating" && row.candidate.digest) {
    const matching = events.filter((e) => splitImage(e.image).repo === c.repo && splitImage(e.image).tag === c.tag && e.digest === row.candidate.digest);
    return matching.length ? Math.max(...matching.map((e) => e.receivedAt.getTime())) : null;
  }
  return null;
}

const loadEvents = (db: Db) => db.select().from(updateEvent).all();

function qualifies(row: UnitRow, config: EmailConfig, events: ReturnType<typeof loadEvents>): boolean {
  const at = candidateAt(row, events);
  if (at == null || at <= config.notifyFrom) return false;
  if (config.mode === "all") return true;
  const a = row.analysis;
  if (!a) return false;
  if (config.mode === "security") return a.security === true;
  return a.verdict === "breaking";
}

function analysisOf(row: UnitRow): EmailAnalysis | null {
  const a = row.analysis;
  if (!a) return null;
  return { verdict: a.verdict, summary: a.summary, excerpt: a.excerpt, security: a.security ?? null, securityExcerpt: a.securityExcerpt ?? null };
}

/**
 * One runner turn for e-mail: queues notices for updates that match the saved filter and sends due rows to
 * each recipient separately. A notice is never queued twice for the same update and recipient.
 */
export async function dispatchEmails(db: Db, send: SendMail = sendMail, now = new Date()): Promise<DispatchSummary> {
  const summary: DispatchSummary = { queued: 0, sent: 0, failed: 0, cancelled: 0 };
  const config = readEmailConfig(db);
  if (!config) return summary;
  const { board } = loadBoard(db, now);
  const events = loadEvents(db);
  const pending = new Map<string, UnitRow>();
  for (const row of board.pending) pending.set(updateKey(row), row);

  for (const [key, row] of pending) {
    if (!qualifies(row, config, events)) continue;
    for (const recipient of config.recipients) {
      const inserted = db.insert(emailNotification).values({
        updateKey: key,
        recipient: recipient.toLowerCase(),
        mode: config.mode,
        container: row.primary.name,
        host: row.host,
        status: "pending",
        attempts: 0,
        createdAt: now,
      }).onConflictDoNothing().run().changes;
      summary.queued += inserted;
    }
  }

  const rows = db.select().from(emailNotification).where(eq(emailNotification.status, "pending")).all();
  for (const notice of rows) {
    const recipient = config.recipients.find((r) => r.toLowerCase() === notice.recipient.toLowerCase());
    const row = pending.get(notice.updateKey);
    if (!recipient || !row) {
      db.delete(emailNotification).where(eq(emailNotification.id, notice.id)).run();
      summary.cancelled++;
      continue;
    }
    if (notice.attempts >= MAX_ATTEMPTS) {
      db.update(emailNotification).set({ status: "failed" }).where(eq(emailNotification.id, notice.id)).run();
      continue;
    }
    if (notice.nextAttemptAt && notice.nextAttemptAt.getTime() > now.getTime()) continue;
    const content = buildNotificationEmail({
      title: row.title,
      from: row.candidate.from,
      to: row.candidate.to,
      mode: notice.mode as EmailMode,
      analysis: analysisOf(row),
      dashboardUrl: dashboardUrl(),
    });
    try {
      await send(config, recipient, content);
      db.update(emailNotification).set({ status: "sent", attempts: notice.attempts + 1, lastAttemptAt: now, nextAttemptAt: null, sentAt: now, lastError: null }).where(eq(emailNotification.id, notice.id)).run();
      summary.sent++;
      logEvent(db, "info", "email", `${row.host}/${row.primary.name} ${row.candidate.from}→${row.candidate.to} · aviso de ${MODE_LABEL[notice.mode as EmailMode]} enviado para ${recipient}`);
    } catch (e) {
      const attempts = notice.attempts + 1;
      const terminal = attempts >= MAX_ATTEMPTS;
      const failure = classifyMailError(e);
      const detail = mailErrorDetail(e, config);
      db.update(emailNotification).set({
        status: terminal ? "failed" : "pending",
        attempts,
        lastAttemptAt: now,
        nextAttemptAt: terminal ? null : new Date(now.getTime() + RETRY_DELAY_MS * attempts),
        lastError: `${failure.kind}: ${detail}`.slice(0, 500),
      }).where(eq(emailNotification.id, notice.id)).run();
      summary.failed++;
      logEvent(db, "error", "email", `${row.host}/${row.primary.name} ${row.candidate.from}→${row.candidate.to} · falha ao enviar aviso de ${MODE_LABEL[notice.mode as EmailMode]} para ${recipient}: ${failure.title}`, detail);
    }
  }
  return summary;
}
