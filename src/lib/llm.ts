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
