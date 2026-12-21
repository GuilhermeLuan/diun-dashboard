import { listModels, PROVIDERS, providerReady, type Provider } from "@/lib/llm";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const provider = new URL(req.url).searchParams.get("provider") as Provider;
  if (!PROVIDERS.includes(provider) || !providerReady(provider)) return Response.json({ error: "invalid_provider", message: "Provedor desconhecido ou sem credencial." }, { status: 400 });
  try {
    return Response.json({ models: await listModels(fetch, provider) });
  } catch {
    return Response.json({ error: "models_unavailable", message: `Não foi possível listar os modelos de ${{ ollama: "Ollama", deepseek: "DeepSeek", opencode: "OpenCode Go" }[provider]}.` }, { status: 502 });
  }
}
