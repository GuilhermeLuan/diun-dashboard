import { db } from "@/lib/db";
import { emailView, saveEmailSettings } from "@/lib/email-settings";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  return Response.json(emailView(db()));
}

export async function PUT(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const result = saveEmailSettings(db(), await req.json().catch(() => null));
  if (!result.ok) return Response.json({ error: "invalid", message: result.message }, { status: 400 });
  return Response.json({ ok: true, message: result.message, view: emailView(db()) });
}
