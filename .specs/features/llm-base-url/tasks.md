# Modelo principal e fallback Tasks

**Approved**: 2026-12-12 - user: "Aprovado, pode implemetar"

**Slice gate**: `npx vitest run tests/unit/analyzer.test.ts tests/unit/security.test.ts tests/unit/llm.test.ts tests/unit/llm-routes.test.ts tests/unit/llm-copy.test.ts --reporter=verbose`
**Run all**: `npx vitest run tests/unit/analyzer.test.ts tests/unit/security.test.ts tests/unit/llm.test.ts tests/unit/llm-routes.test.ts tests/unit/llm-copy.test.ts --reporter=verbose`
**Build**: `npx tsc --noEmit; npx vitest run --reporter=verbose`

## Slices

- [x] **S1** O analyzer percorre os slots (principal, fallback, padrão DeepSeek) - LLM-01..09, LLM-19
  Where: `src/lib/llm.ts` (`Provider`, `Slot`, `providerReady`, `endpoint`, `headers`, `loadSlots`), `src/runner/analyzer.ts`, `tests/unit/llm.test.ts`, `tests/unit/analyzer.test.ts`
- [x] **S2** Ler, listar modelos e salvar a configuração, com auth - LLM-10..17
  Where: `src/lib/llm.ts` (`settingsView`, `saveSettings`, `listModels`), `src/app/api/settings/llm/route.ts`, `src/app/api/settings/llm/models/route.ts`, `tests/unit/llm.test.ts`, `tests/unit/llm-routes.test.ts`
- [x] **S3** Aba "Configurações", textos "O modelo" e docs - LLM-18
  Where: `src/app/(app)/configuracoes/page.tsx`, `src/components/llm-settings.tsx`, `src/components/page-title.tsx`, `src/components/service-row.tsx`, `.env.example`, `README.md`, `tests/unit/llm-copy.test.ts`

## Handoff

**Settled mid-build:** none
**Dispatched:** Verifier, one round, over the commit that adds `proofs.md` after the last code commit (d1bd38d); it writes `verification.md`. No screens sub-agent: no criterion cites a capture.
**Walked:** P2 Independent Test via `e2e/settings.spec.ts` (Playwright, signed in, fixture DB, `OLLAMA_BASE_URL` pointing at a closed port; run on :3101 because :3100 was held by another project's server): Pendentes → link "Configurações" → `/configuracoes` shows "Principal" and "Fallback"; choosing Ollama shows "Não foi possível listar os modelos de Ollama." and a text field; typing `qwen2.5:3b-instruct` and "Salvar" shows "Configuração salva."; reload keeps Ollama and the model; an empty model shows "Escolha um modelo.". Providers with a real model list were not walked (needs a running Ollama).
