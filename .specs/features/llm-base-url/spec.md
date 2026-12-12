# Modelo principal e fallback (Ollama local + DeepSeek) Specification

**Approved**: 2026-12-12 - user: "Aprovado, pode implementar"

## Problem Statement

A análise das release notes só fala com a DeepSeek: a URL e o modelo estão fixos em `src/runner/analyzer.ts`. O usuário quer usar um Ollama local (GTX 1660 Super, 6 GB) como principal e a DeepSeek como fallback quando o Ollama estiver fora. As credenciais ficam no `.env`; o modelo principal e o de fallback são escolhidos numa tela. Sem nada salvo na tela, tudo continua como hoje.

## Goals

- [ ] O analyzer chama o provedor e o modelo principais salvos na tela e, se essa chamada falhar, o fallback.
- [ ] Uma aba "Configurações" escolhe provedor e modelo do principal e do fallback, com os modelos listados pelo próprio provedor.
- [ ] Sem nada salvo, a chamada é a mesma de hoje (DeepSeek, `DEEPSEEK_MODEL`).
- [ ] `.env.example` e `README.md` explicam `OLLAMA_BASE_URL`, a tela e os cuidados com o Ollama (tamanho do contexto, modelo instruct, rede, timeout, análises antigas continuam com o modelo que as gravou); a linha 3 do README diz "a model (a local Ollama or DeepSeek)".

## Out of Scope

| Feature | Reason |
| --- | --- |
| Mais de dois provedores (só Ollama e DeepSeek) | "Fora de escopo" da issue #2 |
| Credenciais (URL do Ollama, chave da DeepSeek) editáveis na tela | Q9: credenciais ficam no `.env` |
| Mudança em `PROMPT`, `response_format`, `verifyVerdict`, `verifySecurity` | Issue #2: a checagem do trecho é a proteção contra o modelo pequeno inventar resultado |
| `compose.yaml` | Os dois serviços já carregam `env_file: .env` (linhas 11 e 34), então `OLLAMA_BASE_URL` chega ao web e ao runner sem mudança |
| Aumentar `TIMEOUT_MS` | A issue #2 só documenta isso no README |
| Refazer análises já gravadas com o modelo novo | Só análises novas usam a configuração nova (issue #2) |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | Sem nada salvo na tela, a chamada à DeepSeek mudar (URL, header, modelo) | LLM-01 |
| N2 | Um trecho que o modelo inventou, fora das notas, ser gravado como breaking | LLM-07 |
| N3 | A `DEEPSEEK_API_KEY` ser enviada ao Ollama ou a outro host | LLM-03 |
| N4 | A `DEEPSEEK_API_KEY` aparecer na tela ou numa resposta da API do dashboard | LLM-16 |
| N5 | A análise gravar o nome de um modelo que não foi o que respondeu | LLM-04 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| O Ollama expõe `POST /v1/chat/completions` compatível com a OpenAI, com o mesmo corpo (`model`, `messages`, `response_format`), sem chave, e a resposta em `choices[0].message.content` | doc | 2026-12-12, ollama/ollama `docs/api/openai-compatibility.mdx` e `docs/quickstart.mdx` (Context7 `/ollama/ollama`): "Supported request fields: model, messages, response_format"; curl em `http://localhost:11434/v1/chat/completions`, "No API key required", "read from choices[0].message.content" |
| `response_format: {type: "json_object"}` é respeitado pelo Ollama | doc | `openai/openai.go`: `case "json_object": format = json.RawMessage(\`"json"\`)` |
| O Ollama lista os modelos instalados em `GET /v1/models`, no formato da OpenAI (`data[].id`) | doc | 2026-12-12, `server/routes.go`: `r.GET("/v1/models", middleware.ListMiddleware(), s.ListHandler)`; `openai-compatibility.mdx` seção `/v1/models` |
| A DeepSeek lista os modelos em `GET https://api.deepseek.com/models` com `Authorization: Bearer`, resposta `{"object":"list","data":[{"id":...}]}` | doc | 2026-12-12, https://api-docs.deepseek.com/api/list-models.md (Context7 `/websites/api-docs_deepseek`) |
| O contexto do Ollama não pode ser definido por requisição pela API da OpenAI | doc | `openai-compatibility.mdx`: "The OpenAI API does not have a way of setting the context size for a model" - só cuidado no README |

## Assumptions & Open Questions

None - every decision was asked and answered below.

**Open questions:** none - all resolved.

## Answers

- Q4 fallback (pedido do usuário, muda o escopo da issue #2): "Vamos adicionar um fallback, caso o Ollama esteja off vamos para o deepseek. Vamos ter preferencia  pelo ollma, mas quero uma forma de configurar isso, o modelo principal e o de fallback" - criteria LLM-04, LLM-05, LLM-06, LLM-10
- Q9 onde configurar: "Quero configurar as credencias no .env, porem quero ocnfigurar o modelo principal e de fallback pelo frotend." - criteria LLM-02, LLM-08, LLM-10, LLM-14; Out of Scope
- Q10 o que a tela escolhe: "Provedor + modelo da lista (Recomendado)" - criteria LLM-10, LLM-11, LLM-12, LLM-13
- Q11 nomes no `.env`: "OLLAMA_BASE_URL + DEEPSEEK_API_KEY (Recomendado)" - criteria LLM-01, LLM-02, LLM-03, LLM-08, LLM-09, LLM-11
- Q12 onde fica a tela: "Aba 'Configurações', design atual (Recomendado)" - criteria LLM-10, LLM-15
- Q2 textos da tela que citam a DeepSeek: "Trocar para 'O modelo…' (Recomendado)" - criteria LLM-18
- Q14 mesmo provedor no principal e no fallback: "Pode, sem regra (Recomendado)" - criteria LLM-14
- Q3 o que nunca pode acontecer: "N1 DeepSeek mudar sem config, N2/N5 trecho ou modelo falso, N3 chave em outro host, N4 chave na tela" - criteria LLM-01, LLM-07, LLM-04, LLM-03, LLM-16 (tabela Must never)
- Q13 o que dispara o fallback: "Qualquer falha, 1x por rodada (Recomendado)" - criteria LLM-04, LLM-05, LLM-06, LLM-19

## User Stories

### P1: Principal com fallback no analyzer ⭐ MVP

**User Story**: Como admin do homelab, quero que as release notes sejam lidas pelo meu Ollama e, se ele estiver fora, pela DeepSeek.

**Acceptance Criteria**:

1. **LLM-01** WHILE nenhuma configuração foi salva na tela, o analyzer SHALL enviar cada análise só para `https://api.deepseek.com/chat/completions` com `DEEPSEEK_MODEL` (padrão `deepseek-chat`) e `Authorization: Bearer <DEEPSEEK_API_KEY>`, sem fallback.
2. **LLM-02** WHEN o principal salvo é Ollama com o modelo `qwen2.5:3b-instruct` e `OLLAMA_BASE_URL` é `http://ollama.test:11434/v1` THEN o analyzer SHALL enviar a análise para `http://ollama.test:11434/v1/chat/completions` com `model = qwen2.5:3b-instruct`.
3. **LLM-03** The analyzer SHALL enviar o header `Authorization` só nas chamadas à DeepSeek e nunca nas chamadas ao Ollama.
4. **LLM-04** IF a chamada ao principal falha (erro de rede, timeout, HTTP fora de 2xx ou resposta que não é JSON) e há fallback salvo THEN o analyzer SHALL mandar as mesmas notas ao fallback e gravar a resposta dele com `model` = o modelo do fallback.
5. **LLM-05** WHEN o principal salvo já falhou uma vez numa rodada do analyzer e há fallback pronto THEN o analyzer SHALL mandar as análises restantes dessa rodada direto ao fallback, sem chamar o principal; a rodada seguinte volta a tentar o principal.
6. **LLM-06** IF o principal falha e o fallback também falha, ou não há fallback THEN o analyzer SHALL gravar `verdict = unknown`, `reason = fetch_failed`.
7. **LLM-07** WHEN o modelo que respondeu (principal ou fallback) cita um trecho que não está literalmente nas notas THEN o analyzer SHALL gravar `verdict = unknown`, `reason = unverified_excerpt`, sem chamar o fallback.
8. **LLM-08** IF um slot salvo na tela aponta para um provedor sem credencial no `.env` (`OLLAMA_BASE_URL` ou `DEEPSEEK_API_KEY` vazia ou ausente) THEN o analyzer SHALL pular esse slot sem chamá-lo; o padrão de LLM-01 (nada salvo) não é pulado e só omite o header `Authorization` quando a chave está vazia.
19. **LLM-19** IF todos os slots foram pulados por LLM-08 THEN o analyzer SHALL gravar `verdict = unknown`, `reason = fetch_failed` sem chamar ninguém.
9. **LLM-09** WHEN `OLLAMA_BASE_URL` termina em `/` THEN o analyzer SHALL tirar essa `/` antes de juntar `/chat/completions` ou `/models`.

**Independent Test**: `npx vitest run tests/unit/analyzer.test.ts --reporter=verbose` com um `fetch` falso que registra URL, headers e corpo e falha sob comando.

---

### P2: Aba "Configurações" ⭐ MVP

**User Story**: Como admin do homelab, quero escolher na tela qual provedor e modelo são o principal e qual é o fallback.

**Acceptance Criteria**:

10. **LLM-10** WHEN o admin abre a aba "Configurações" THEN o sistema SHALL mostrar "Principal" e "Fallback", cada um com provedor e modelo, preenchidos com o que está salvo, ou com DeepSeek + `DEEPSEEK_MODEL` no principal e "Nenhum" no fallback quando nada foi salvo.
11. **LLM-11** The tela SHALL oferecer como provedor só Ollama (se `OLLAMA_BASE_URL` existe) e DeepSeek (se `DEEPSEEK_API_KEY` existe); o fallback também oferece "Nenhum".
12. **LLM-12** WHEN o admin escolhe um provedor THEN a tela SHALL listar no campo de modelo os `id` que o `GET /models` desse provedor devolve, buscados pelo servidor.
13. **LLM-13** IF a lista de modelos não pode ser buscada THEN a tela SHALL mostrar "Não foi possível listar os modelos de <provedor>." e um campo de texto para digitar o nome do modelo.
14. **LLM-14** WHEN o admin usa "Salvar" com provedor e modelo no principal (o fallback pode repetir o provedor do principal) THEN o sistema SHALL gravar a escolha, mostrar "Configuração salva." e a próxima rodada do analyzer SHALL usá-la.
15. **LLM-15** IF uma requisição para ler, listar modelos ou salvar a configuração chega sem sessão THEN o sistema SHALL responder 401 sem ler nem gravar nada.
16. **LLM-16** The tela e as respostas da API de configuração SHALL nunca conter o valor de `DEEPSEEK_API_KEY`.
17. **LLM-17** IF o admin usa "Salvar" sem modelo num slot com provedor THEN o sistema SHALL recusar com "Escolha um modelo." e não gravar nada.
18. **LLM-18** The dashboard SHALL dizer "O modelo" onde hoje diz "O DeepSeek": no subtítulo da página (`page-title.tsx`) e nos dois avisos da confirmação (`service-row.tsx`).

**Independent Test**: entrar como admin, abrir "Configurações", escolher Ollama + modelo no principal e DeepSeek no fallback, salvar, recarregar e ver os valores salvos.

---

## Differences from the source

None - o produto segue a issue #2 com as mudanças pedidas pelo usuário em Q4 e Q9 (fallback e escolha na tela). O nome `LLM_BASE_URL` da issue virou `OLLAMA_BASE_URL` pela resposta Q11.

## Sources

- https://github.com/GuilhermeLuan/diun-dashboard/issues/2 - binding: arquivos, cuidados do README, `PROMPT`/verificações intactos, texto do erro `DeepSeek <status>` → `LLM <status>` (só o `catch` lê)
