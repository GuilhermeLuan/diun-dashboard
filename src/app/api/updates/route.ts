import { db } from "@/lib/db";
import { LOCAL_HOST } from "@/lib/hosts";
import { requestUpdate } from "@/lib/updates";
import { loadBoard } from "@/server/board";
import { sessionUser, unauthorized } from "@/server/session";

export async function POST(req: Request) {
  const user = await sessionUser(req.headers);
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { container?: unknown; host?: unknown; skipBackup?: unknown };
  const host = typeof body.host === "string" ? body.host : LOCAL_HOST;
  // the target and the analysis come from the server's own view, never from the client
  const { board } = loadBoard(db());
  const row = typeof body.container === "string" ? board.pending.find((r) => r.host === host && r.containers.includes(body.container as string)) : undefined;
  const fixed = row?.primary.tagKind === "fixed";
  const r = requestUpdate(db(), body.container, user.email, { analysisId: row?.analysis?.id ?? null, targetVersion: fixed ? row!.candidate.toVersion : null, host, skipBackup: body.skipBackup === true });
  return Response.json(r.body, { status: r.status });
}

