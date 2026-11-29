import { db } from "@/lib/db";
import { loadBoard } from "@/server/board";
import { sessionUser, unauthorized } from "@/server/session";
import { summaryTokenMatches } from "@/server/summary";

export async function GET(req: Request) {
  if (!summaryTokenMatches(req.headers.get("x-summary-token")) && !(await sessionUser(req.headers))) return unauthorized();
  const { pending, updatable_now, breaking, oldest_days, oldest_container, attention } = loadBoard(db()).summary;
  return Response.json({ pending, updatable_now, breaking, oldest_days, oldest_container, attention });
}
