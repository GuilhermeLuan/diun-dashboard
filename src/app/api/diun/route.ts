import { db } from "@/lib/db";
import { ingestNotice } from "@/lib/diun";

export async function POST(req: Request) {
  const payload = await req.json().catch(() => ({}));
  const status = ingestNotice(db(), req.headers.get("x-diun-secret"), payload);
  if (status === 204) return new Response(null, { status: 204 });
  if (status === 401) return Response.json({ error: "unauthorized", message: "Segredo do Diun inválido." }, { status: 401 });
  return Response.json({ error: "invalid_notice", message: "Aviso do Diun incompleto." }, { status: 400 });
}
