import { eq } from "drizzle-orm";
import { setting, type Db } from "@/lib/db";

export type Provider = "ollama" | "deepseek";
export type Slot = { provider: Provider; model: string };

export const PROVIDERS: Provider[] = ["ollama", "deepseek"];
const DEEPSEEK_URL = "https://api.deepseek.com";

export const providerReady = (p: Provider): boolean => !!(p === "ollama" ? process.env.OLLAMA_BASE_URL : process.env.DEEPSEEK_API_KEY);

/** The DeepSeek address is a constant, so its key can never be sent to another host (N3). */
export function endpoint(p: Provider, path: "/chat/completions" | "/models"): string {
  const base = p === "deepseek" ? DEEPSEEK_URL : (process.env.OLLAMA_BASE_URL ?? "").replace(/\/$/, "");
  return base + path;
}

export function headers(p: Provider): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (p === "deepseek" && process.env.DEEPSEEK_API_KEY) h.Authorization = `Bearer ${process.env.DEEPSEEK_API_KEY}`;
  return h;
}

export const defaultSlot = (): Slot => ({ provider: "deepseek", model: process.env.DEEPSEEK_MODEL ?? "deepseek-chat" });

function savedSlot(db: Db, key: "llm_primary" | "llm_fallback"): Slot | null {
  const raw = db.select().from(setting).where(eq(setting.key, key)).get()?.value;
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Slot;
    return PROVIDERS.includes(s.provider) && typeof s.model === "string" && s.model ? s : null;
  } catch {
    return null;
  }
}

/** The slots to try, in order. Nothing saved: today's DeepSeek call, unfiltered (LLM-01). Saved: only slots whose credential exists (LLM-08). */
export function loadSlots(db: Db): Slot[] {
  const primary = savedSlot(db, "llm_primary");
  if (!primary) return [defaultSlot()];
  return [primary, savedSlot(db, "llm_fallback")].filter((s): s is Slot => !!s && providerReady(s.provider));
}

export type SlotView = Slot & { ready: boolean };
export type SettingsView = { primary: SlotView; fallback: SlotView | null; providers: Provider[] };

/** A saved slot whose provider lost its credential is shown with `ready: false`, never reset (LLM-10, LLM-11). Never carries a key (N4). */
export function settingsView(db: Db): SettingsView {
  const view = (s: Slot): SlotView => ({ ...s, ready: providerReady(s.provider) });
  const fallback = savedSlot(db, "llm_fallback");
  return {
    primary: view(savedSlot(db, "llm_primary") ?? defaultSlot()),
    fallback: fallback ? view(fallback) : null,
    providers: PROVIDERS.filter(providerReady),
  };
}

const MAX_MODEL = 200;

function parseSlot(v: unknown): Slot | string {
  const o = v as { provider?: unknown; model?: unknown } | null;
  if (!o || typeof o !== "object" || typeof o.provider !== "string" || !PROVIDERS.includes(o.provider as Provider)) return "Escolha um provedor.";
  const provider = o.provider as Provider;
  if (!providerReady(provider)) return `O provedor ${provider} não tem credencial no .env.`;
  const model = typeof o.model === "string" ? o.model.trim() : "";
  if (!model) return "Escolha um modelo.";
  if (model.length > MAX_MODEL) return "O nome do modelo é grande demais.";
  return { provider, model };
}

/** Validates both slots before writing either (LLM-14, LLM-17). */
export function saveSettings(db: Db, body: unknown): { ok: true; message: string } | { ok: false; message: string } {
  const b = body as { primary?: unknown; fallback?: unknown } | null;
  if (!b || typeof b !== "object" || !("primary" in b) || !("fallback" in b)) return { ok: false, message: "Corpo inválido." };
  const primary = parseSlot(b.primary);
  if (typeof primary === "string") return { ok: false, message: primary };
  const fallback = b.fallback === null ? null : parseSlot(b.fallback);
  if (typeof fallback === "string") return { ok: false, message: fallback };
  const put = (key: string, slot: Slot) => db.insert(setting).values({ key, value: JSON.stringify(slot) }).onConflictDoUpdate({ target: setting.key, set: { value: JSON.stringify(slot) } }).run();
  db.transaction((tx) => {
    put("llm_primary", primary);
    if (fallback) put("llm_fallback", fallback);
    else tx.delete(setting).where(eq(setting.key, "llm_fallback")).run();
  });
  return { ok: true, message: "Configuração salva." };
}

/** The ids the provider lists, asked by the server so the key never reaches the browser (LLM-12). Throws when it cannot. */
export async function listModels(fetchFn: (url: string, init?: RequestInit) => Promise<Response>, p: Provider): Promise<string[]> {
  const res = await fetchFn(endpoint(p, "/models"), { headers: headers(p), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const body = (await res.json()) as { data: { id: string }[] };
  return body.data.map((m) => m.id);
}
