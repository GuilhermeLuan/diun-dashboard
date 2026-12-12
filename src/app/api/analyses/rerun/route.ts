import { db } from "@/lib/db";
import { requestReanalysis } from "@/server/board";
import { sessionUser, unauthorized } from "@/server/session";

export async function POST(req: Request) {
  const user = await sessionUser(req.headers);
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { container?: unknown; host?: unknown; failed?: unknown };
  const r = requestReanalysis(db(), { container: body.container, host: typeof body.host === "string" ? body.host : undefined, failed: body.failed === true }, user.email);
  if (!r.ok) return Response.json({ error: "not_found", message: "Nada pendente para esse container." }, { status: 404 });
  return Response.json({ ok: true, requested: r.requested }, { status: 202 });
}
