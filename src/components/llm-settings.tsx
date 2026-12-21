"use client";
import { useEffect, useState } from "react";
import type { Provider, SettingsView } from "@/lib/llm";
import { Button } from "@/components/ui";

const NAMES: Record<Provider, string> = { ollama: "Ollama", deepseek: "DeepSeek", opencode: "OpenCode Go" };
const field = "rounded-md border border-line bg-surface px-3 py-2 text-[13px]";

type SlotState = { provider: Provider | ""; model: string; ready: boolean };

function SlotForm({ title, state, providers, optional, onChange }: { title: string; state: SlotState; providers: Provider[]; optional?: boolean; onChange: (s: SlotState) => void }) {
  const [models, setModels] = useState<string[] | null>(null);
  const [failed, setFailed] = useState("");
  const { provider } = state;
  useEffect(() => {
    setModels(null);
    setFailed("");
    if (!provider || !state.ready) return;
    let live = true;
    fetch(`/api/settings/llm/models?provider=${provider}`)
      .then(async (r) => (r.ok ? ((await r.json()) as { models: string[] }).models : Promise.reject(await r.json())))
      .then((m) => live && setModels(m))
      .catch((e: { message?: string }) => live && setFailed(e.message ?? `Não foi possível listar os modelos de ${NAMES[provider]}.`));
    return () => { live = false; };
  }, [provider, state.ready]);
  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      <label className="flex flex-col gap-1 text-[13px] text-muted">Provedor
        <select aria-label={`Provedor ${title}`} className={field} value={provider} onChange={(e) => onChange({ provider: e.target.value as Provider | "", model: "", ready: true })}>
          {optional && <option value="">Nenhum</option>}
          {provider && !providers.includes(provider) && <option value={provider}>{NAMES[provider]} (sem credencial)</option>}
          {providers.map((p) => <option key={p} value={p}>{NAMES[p]}</option>)}
        </select>
      </label>
      {provider && !state.ready && <p className="text-xs text-breaking">{NAMES[provider]} está sem credencial no .env: o analisador pula este provedor.</p>}
      {provider && (
        <label className="flex flex-col gap-1 text-[13px] text-muted">Modelo
          {models ? (
            <select aria-label={`Modelo ${title}`} className={field} value={state.model} onChange={(e) => onChange({ ...state, model: e.target.value })}>
              {!models.includes(state.model) && <option value={state.model}>{state.model || "Escolha um modelo"}</option>}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : (
            <input aria-label={`Modelo ${title}`} className={field} value={state.model} onChange={(e) => onChange({ ...state, model: e.target.value })} />
          )}
        </label>
      )}
      {failed && <p className="text-xs text-breaking">{failed}</p>}
    </section>
  );
}

export function LlmSettings({ initial }: { initial: SettingsView }) {
  const [primary, setPrimary] = useState<SlotState>(initial.primary);
  const [fallback, setFallback] = useState<SlotState>(initial.fallback ?? { provider: "", model: "", ready: true });
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const save = async () => {
    const slot = (s: SlotState) => ({ provider: s.provider, model: s.model });
    const res = await fetch("/api/settings/llm", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ primary: slot(primary), fallback: fallback.provider ? slot(fallback) : null }) });
    setMessage({ text: ((await res.json()) as { message: string }).message, ok: res.ok });
  };
  return (
    <div className="flex max-w-[560px] flex-col gap-4">
      <SlotForm title="Principal" state={primary} providers={initial.providers} onChange={setPrimary} />
      <SlotForm title="Fallback" state={fallback} providers={initial.providers} optional onChange={setFallback} />
      <div className="flex items-center gap-3">
        <Button onClick={save}>Salvar</Button>
        {message && <span role="status" className={`text-[13px] ${message.ok ? "text-safe" : "text-danger"}`}>{message.text}</span>}
      </div>
    </div>
  );
}
