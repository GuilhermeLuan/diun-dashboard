import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

const refuseSignUp = (req: Request) =>
  new URL(req.url).pathname.includes("/sign-up") ? Response.json({ error: "sign_up_disabled", message: "Cadastro desativado." }, { status: 403 }) : null;

export async function GET(req: Request) {
  return refuseSignUp(req) ?? toNextJsHandler(auth()).GET(req);
}
export async function POST(req: Request) {
  return refuseSignUp(req) ?? toNextJsHandler(auth()).POST(req);
}
