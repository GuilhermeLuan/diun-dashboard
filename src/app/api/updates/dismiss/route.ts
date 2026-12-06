import { db } from "@/lib/db";
import { dismissVersion } from "@/server/board";
import { sessionUser, unauthorized } from "@/server/session";

export async function POST(req: Request) {
  const user = await sessionUser(req.headers);
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { container?: unknown; host?: unknown };
  // the version comes from the server's board, never from the client
  if (!dismissVersion(db(), body.container, user.email, new Date(), typeof body.host === "string" ? body.host : undefined)) return Response.json({ error: "not_found", message: "Nada pendente para esse container." }, { status: 404 });
  return Response.json({ ok: true });
}
