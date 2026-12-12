import { db } from "@/lib/db";
import { saveSettings, settingsView } from "@/lib/llm";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  return Response.json(settingsView(db()));
}

export async function PUT(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const result = saveSettings(db(), await req.json().catch(() => null));
  return Response.json(result.ok ? result : { error: "invalid", message: result.message }, { status: result.ok ? 200 : 400 });
}
