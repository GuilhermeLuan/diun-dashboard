import { db } from "@/lib/db";
import { requestRollback } from "@/lib/updates";
import { sessionUser, unauthorized } from "@/server/session";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await sessionUser(req.headers);
  if (!user) return unauthorized();
  const r = requestRollback(db(), Number((await ctx.params).id), user.email);
  return Response.json(r.body, { status: r.status });
}
