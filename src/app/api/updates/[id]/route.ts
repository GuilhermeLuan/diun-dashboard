import { db } from "@/lib/db";
import { getRequest } from "@/lib/updates";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const r = getRequest(db(), Number((await ctx.params).id));
  if (!r) return Response.json({ error: "not_found", message: "Atualização não encontrada." }, { status: 404 });
  return Response.json(r);
}
