import { db } from "@/lib/db";
import { listLogs } from "@/lib/logs";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const events = listLogs(db(), new URL(req.url).searchParams.get("nivel") === "erro");
  return Response.json({ events });
}
