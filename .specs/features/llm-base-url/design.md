# Modelo principal e fallback Design

**Spec**: `.specs/features/llm-base-url/spec.md`
**Status**: Draft
**Reviewed**: review.md

---

## Architecture Overview

```mermaid
flowchart TD
    UI["/configuracoes (form)"] -->|PUT /api/settings/llm| API[route handlers]
    UI -->|GET /api/settings/llm/models?provider| API
    API --> LIB["src/lib/llm.ts (config, slots, models)"]
    LIB --> SET[(setting: llm_primary, llm_fallback)]
    RUN[analyzePending] --> LIB
    RUN -->|slot 1, then slot 2 on failure| LLM[Ollama / DeepSeek]
```

Uma regra por lugar: `src/lib/llm.ts` decide quais slots existem, com que URL, header e modelo (web e runner usam o mesmo código); `analyzer.ts` só percorre os slots; as rotas só autenticam e chamam `llm.ts`.

## Code Reuse Analysis

| Component | Location | How to Use |
| --- | --- | --- |
| `setting` table (key/value, já criada no DDL) | `src/lib/db.ts:104,132` | Guarda `llm_primary` e `llm_fallback` como JSON `{provider, model}`; sem migração |
| `sessionUser`, `unauthorized` | `src/server/session.ts` | Primeiras linhas de cada rota, como em `api/updates/dismiss/route.ts` |
| `PageTitle` e as abas | `src/components/page-title.tsx` | Ganha a aba "Configurações" |
| `loadBoard` | `src/server/board.ts` | Contagem de pendentes do `PageTitle` |
| `askModel`, `verifyVerdict`, `verifySecurity`, `PROMPT` | `src/runner/analyzer.ts`, `src/lib/analysis.ts` | Ficam; `askModel` passa a receber o slot |
| `tempDb`, `fakeFetch` | `tests/helpers/db.ts`, `tests/unit/analyzer.test.ts` | Estilo dos testes novos |

## Components

### `src/lib/llm.ts`

- **Purpose**: o que é um slot, quais provedores estão prontos e como falar com cada um.
- **Interfaces**:
  - `type Provider = "ollama" | "deepseek"`; `type Slot = { provider: Provider; model: string }`
  - `providerReady(p): boolean` - ollama: `OLLAMA_BASE_URL` não vazia; deepseek: `DEEPSEEK_API_KEY` não vazia
  - `endpoint(p, path: "/chat/completions" | "/models"): string` - deepseek: `https://api.deepseek.com` fixo; ollama: `OLLAMA_BASE_URL` sem as `/` do fim (LLM-09)
  - `headers(p): Record<string,string>` - `Authorization: Bearer` só se `p === "deepseek"` (LLM-03)
  - `loadSlots(db): Slot[]` - sem `llm_primary` salvo: `[{deepseek, DEEPSEEK_MODEL ?? "deepseek-chat"}]`, sem filtro (LLM-01; `headers` omite `Authorization` se a chave está vazia); com: principal e fallback salvos, filtrados por `providerReady` (LLM-08); pode devolver lista vazia (LLM-19)
  - `settingsView(db)`: `{ primary: Slot & {ready}, fallback: (Slot & {ready}) | null, providers: Provider[] }` - um slot salvo cujo provedor perdeu a credencial é mostrado com `ready:false` e um aviso, nunca apagado em silêncio para a tela (LLM-10, LLM-11); o principal padrão é o da regra de `loadSlots`
  - `saveSettings(db, body: unknown)`: corpo `{primary:{provider,model}, fallback:{provider,model}|null}`; `{ok:true}` ou `{ok:false, message}`. Recusa (nada gravado, rota responde 400): corpo fora desse formato, provedor desconhecido ou sem credencial, modelo vazio depois de `trim()` ("Escolha um modelo.", LLM-17) ou com mais de 200 caracteres. Grava os dois slots numa transação (LLM-14)
  - `listModels(fetchFn, p): Promise<string[]>` - `GET endpoint(p,"/models")` com `headers(p)`, timeout 10 s, `data[].id`; lança em erro (LLM-12, LLM-13)
- **Dependencies**: `db.ts`, variáveis de ambiente.

### `src/runner/analyzer.ts`

- `analyzePending` carrega `loadSlots(db)` uma vez e guarda `primaryDown = false` local à chamada (LLM-05: a rodada seguinte recomeça).
- `askModel(fetchFn, notes, slot)` usa `endpoint`/`headers`; o erro vira `LLM ${status}`.
- `ask(notes)`: lista vazia → lança (cai no `catch`, `fetch_failed`, LLM-19). Senão, para cada slot: um slot que é o principal salvo e já falhou nesta rodada (`primaryDown`) é pulado só se existe um slot depois dele; tenta; se lançar, marca `primaryDown` quando era o principal salvo e existe um slot depois dele, e passa ao próximo; se todos lançarem, relança (`catch` existente, `fetch_failed`, LLM-06). Sem fallback, ou com o padrão de LLM-01, nada é pulado nunca. Se o principal salvo foi filtrado por LLM-08, o fallback é só um slot e não é pulado. Devolve `{answer, slot}`; `model: slot.model` é o que se grava (LLM-04, N5).
- Resposta com trecho inválido não lança: `verifyVerdict`/`verifySecurity` seguem iguais e não disparam fallback (LLM-07).

### Rotas

- `src/app/api/settings/llm/route.ts`: `GET` → `settingsView`; `PUT` → `saveSettings` (400 com a `message`, 200 com `{ok:true, message:"Configuração salva."}`).
- `src/app/api/settings/llm/models/route.ts`: `GET ?provider=` → 400 se o provedor é desconhecido ou sem credencial (nunca chama `fetch`); `{models}` ou 502 `{error:"models_unavailable", message:"Não foi possível listar os modelos de <provedor>."}` (LLM-13).
- As duas chamam `sessionUser` antes de qualquer leitura (LLM-15).

### Tela

- `src/app/(app)/configuracoes/page.tsx` (server): `settingsView(db())` → `LlmSettings` (client, `src/components/llm-settings.tsx`).
- `LlmSettings`: dois blocos "Principal" e "Fallback"; ao trocar o provedor busca `/api/settings/llm/models`; erro → mensagem e `<input>` de texto; "Salvar" → PUT; mostra a `message` devolvida.
- `PageTitle` ganha `tab: "configuracoes"` e o link; subtítulo e avisos do `service-row.tsx` passam a dizer "O modelo" (LLM-18).

## Data Models

`setting.key = "llm_primary" | "llm_fallback"`, `value = JSON {provider, model}`. Fallback "Nenhum" apaga a linha `llm_fallback`.

## Must never

| # | Mechanism |
| --- | --- |
| N1 | `loadSlots` devolve o slot DeepSeek padrão, com a URL e o modelo de hoje, quando `llm_primary` não existe; `endpoint("deepseek")` não lê nenhuma variável |
| N2 | `verifyVerdict`/`verifySecurity` não mudam e rodam sobre a resposta de qualquer slot; só uma exceção de `askModel` aciona o fallback |
| N3 | `headers(p)` é o único lugar que monta `Authorization` e só para `deepseek`; a URL da DeepSeek é constante, o Ollama nunca recebe o header |
| N4 | `settingsView` e as respostas das rotas devolvem só provedor, modelo e a lista de provedores prontos (booleano por provedor), nunca o valor da chave |
| N5 | `model` gravado vem do `slot` que respondeu, devolvido por `ask` |

## Risks & Concerns

| Concern | Location | Impact | Mitigation |
| --- | --- | --- | --- |
| `JSON.parse` e o acesso a `choices[0]` já estão dentro de `askModel`, então resposta inválida do principal aciona o fallback; ok com LLM-04 | `src/runner/analyzer.ts:30-32` | Nenhum | Mantido, coberto por teste |
| Testes existentes não definem `DEEPSEEK_API_KEY` | `tests/unit/analyzer.test.ts`, `security.test.ts` | Quebrariam se o padrão fosse filtrado | O slot padrão (nada salvo) não é filtrado por LLM-08, então os testes existentes seguem sem mudança |
| `GET /models` do Ollama fora do ar demora até o timeout | `listModels` | Tela lenta | Timeout de 10 s e o campo de texto (LLM-13) |

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Onde guardar a escolha | tabela `setting` existente, JSON por slot | Web e runner já compartilham o banco; sem migração |
| Quando o runner lê a escolha | uma vez por `analyzePending` | LLM-14 diz "próxima rodada"; evita ler o banco a cada análise |
