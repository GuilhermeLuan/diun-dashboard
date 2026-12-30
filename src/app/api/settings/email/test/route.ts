import { db } from "@/lib/db";
import { readEmailConfig, saveLastTest, emailView } from "@/lib/email-settings";
import { logEvent } from "@/lib/logs";
import { sendTestEmails } from "@/lib/mail";
import { sessionUser, unauthorized } from "@/server/session";

export async function POST(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const config = readEmailConfig(db());
  if (!config) return Response.json({ error: "not_configured", message: "Salve a configuração antes de testar." }, { status: 400 });
  const result = await sendTestEmails(config);
  saveLastTest(db(), result);
  if (result.ok) {
    logEvent(db(), "info", "email", `teste de e-mail enviado para ${config.recipients.length} ${config.recipients.length === 1 ? "destinatário" : "destinatários"}`);
    return Response.json({ ok: true, message: result.message, view: emailView(db()) });
  }
  logEvent(db(), "error", "email", `teste de e-mail falhou · ${result.error.title}`, result.error.detail);
  return Response.json({ ok: false, error: "test_failed", message: "Falha no teste.", view: emailView(db()) }, { status: 502 });
}
