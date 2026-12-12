# Logs do app e botão "Analisar de novo"

**Approved**: 2026-12-12 - user: "Aprovado, pode implementar"
**Settled mid-build:** none
**Review:** sent at 30e38a5
**Fix pass:** done - review finding 1: rows being re-analysed leave the safe batch
**Break the plan:** round 1 - critical: 0, high: 3 - (1) reanálise que falha sobrescreve um veredito bom: fica, é o que o usuário aprovou em Q5 ("substitui, mesmo quando a anterior era seguro ou breaking") e a linha vira "Inconclusivo", que ainda exige a confirmação extra antes de atualizar; (2) a reanálise bloqueava o laço do runner: agora uma linha por volta do laço e `claimNext` roda antes de cada uma, critério 23 sem o "10 s"; (3) redação de segredos incompleta: critérios 1 e 14 e o mecanismo agora cobrem `GITHUB_TOKEN`, usuário e senha da URL do Ollama, e o endereço logado perde usuário, senha e query

## Problem

Com o Ollama como modelo principal, três serviços (Backrest, Homepage, Metube) ficaram com "Análise falhou, tentaremos de novo" e não há como saber por quê: o `catch` do analyzer (`src/runner/analyzer.ts`) engole o erro e o runner só imprime poucas linhas no stdout. Quem paga é o admin, que precisa de SSH e adivinha a causa; e a análise só é refeita no próximo inventário (até 6 horas).

Quando isso sair, o admin vê no app o que o runner fez e por que cada falha aconteceu, e refaz a análise de um serviço (ou de todos os que falharam) com um clique.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Uma chave de API ou o header `Authorization` aparecer num log, no banco, no stdout ou na tela | `logEvent` é o único caminho de escrita e troca o valor de `DEEPSEEK_API_KEY`, o de `GITHUB_TOKEN`, o usuário e a senha de `OLLAMA_BASE_URL` e qualquer `Bearer <token>` por `***` antes de gravar e imprimir, e o endereço logado é `origem + caminho` sem usuário, senha nem query; os logs nunca recebem os headers da requisição | 14 |
| Um erro ao gravar um log interromper ou mudar o resultado de uma análise, atualização ou inventário | `logEvent` engole qualquer exceção da gravação e da impressão | 15 |
| A tabela de logs crescer sem limite | `pruneLogs` apaga o que tem mais de 14 dias no começo de cada rodada de inventário | 16 |
| Dois cliques seguidos em "Analisar de novo" gerarem duas chamadas ao modelo para o mesmo serviço | o pedido é uma linha `setting` com chave `reanalyze:<unitKey>` inserida com `onConflictDoNothing`; o runner a apaga ao terminar a linha | 26 |
| Alguém sem sessão ler logs ou pedir reanálise | `sessionUser` antes de qualquer leitura nas rotas; a página fica no layout `(app)`, que redireciona para o login | 21, 28 |

## External behavior

None - os logs só registram o que GitHub, Ollama e DeepSeek já devolvem hoje (status HTTP, erro de rede, corpo da resposta); a reanálise usa as mesmas chamadas da análise de hoje. Nenhuma chamada nova a terceiros.

## Shape

Reaproveita `loadBoard` (linhas e chaves de unidade), o laço de `analyzePending`, a tabela `setting` para os pedidos de reanálise (como `inventory_requested_at`) e o `PageTitle` com as abas. Toda regra que muda o que o usuário vê (o filtro "Só erros", a ordem, o limite de 200, a retenção, a redação de segredos, o que a reanálise refaz) roda em `src/lib/logs.ts`, `src/runner/analyzer.ts` e `src/server/board.ts`, que os testes unitários alcançam; as páginas só mostram o resultado.

1. runner -> `logEvent` (new) - cada passo do analyzer, do executor, do inventário e da sondagem de hosts grava um evento e o imprime no stdout.
2. `logEvent` (new) -> `app_log` (door 1) - grava linha com horário, nível, área, mensagem e detalhe; `pruneLogs` (new) apaga o antigo no início de cada rodada de inventário.
3. browser -> `GET /logs` (new) - `listLogs` (new) devolve os 200 mais recentes, só `error` com `?nivel=erro`.
4. browser -> `POST /api/analyses/rerun` (new) - `requestReanalysis` (new) em `src/server/board.ts` grava `reanalyze:<unitKey>` em `setting` (exists) para a linha, ou para toda linha `fetch_failed`.
5. runner (exists), a cada volta do laço e depois de `claimNext` (exists) não achar pedido, -> `analyzePending` (exists) com `only` - refaz a faixa de uma linha pedida por volta, grava a análise no lugar da anterior e apaga o pedido da linha; um pedido de atualização que chegar espera no máximo uma linha.
6. browser -> `loadBoard` (exists) marca `reanalyzing` na linha com pedido aberto; `ServiceRow` (exists) mostra "Analisando…" e recarrega até o pedido sumir.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Web routes
    participant Q as requestReanalysis / loadBoard / listLogs
    participant S as setting / app_log (SQLite)
    participant R as Runner (analyzePending, logEvent, pruneLogs)
    participant U as ServiceRow
    B->>W: 4. POST /api/analyses/rerun
    W->>Q: 4. requestReanalysis
    Q->>S: 4. reanalyze:unitKey
    W-->>B: 202
    R->>S: 5. lê pedidos (tick de 5 s)
    R->>R: 5. claimNext (sem pedido), analyzePending(only)
    R->>S: 1-2. logEvent(...), pruneLogs, análise no lugar da anterior; apaga o pedido
    U->>Q: 6. loadBoard marca reanalyzing; ServiceRow mostra Analisando…
    B->>W: 3. GET /logs
    W->>Q: 3. listLogs
    Q->>S: 3. lê app_log
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nada muda de significado |
| stored data | tabela `app_log` nova, criada pelo `CREATE TABLE IF NOT EXISTS` do DDL de `src/lib/db.ts`; nada a migrar |
| readers | a página `/logs`; `ServiceRow` lê `reanalyzing` |
| shared code | `analyzePending` (`src/runner/analyzer.ts`) ganha `opts.force` e grava eventos - callers (`grep -rn analyzePending src`): `src/runner/main.ts` duas vezes, nenhum muda a chamada; `askModel` guarda o trecho da resposta que não é JSON - caller só `asker`; `log` de `src/runner/main.ts` passa a chamar `logEvent` - callers: o próprio `main.ts`; `processRequest` (`src/runner/executor.ts`) ganha eventos - caller `runRequest` em `dispatch.ts`; `probeHosts` (`src/runner/hosts.ts`) ganha eventos - caller `main.ts`; `RowView` (`src/components/service-row.tsx`) ganha `reanalyzing` - caller `src/app/(app)/page.tsx` |

```mermaid
erDiagram
    SETTING ||--o{ REANALYZE_REQUEST : "chave reanalyze:unitKey"
    APP_LOG ||--o{ APP_LOG : "sem relação"
```

New: `app_log`; pedidos de reanálise são linhas de `setting` com prefixo `reanalyze:`. One-way constraints: nenhuma (door 1 é a forma da tabela).

States: none - um pedido de reanálise existe ou não; "Analisando…" é a presença da linha `setting`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /logs` | `?nivel=erro` (opcional) | página com os eventos | 200, 307 para `/login` sem sessão | admin logado |
| `GET /api/logs` | `?nivel=erro` (opcional) | `{events: [{id, at, level, area, message, detail}]}` | 200, 401 | admin logado |
| `POST /api/analyses/rerun` | `{container, host?}` ou `{failed: true}` | `{ok: true, requested: n}` | 202, 404 `not_found` "Nada pendente para esse container.", 401 | admin logado |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| `app_log` (door 1) | `CREATE TABLE IF NOT EXISTS app_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, level TEXT NOT NULL, area TEXT NOT NULL, message TEXT NOT NULL, detail TEXT); CREATE INDEX IF NOT EXISTS app_log_at ON app_log(at)` | guardar os eventos em arquivo no volume: o web não leria sem montar o arquivo e o filtro por nível viraria varredura de texto |

- Nothing else in this change is hard to reverse

## Criteria

### P1: Registrar o que o runner faz ⭐ MVP

**User Story**: Como admin, quero que cada passo do runner deixe um evento com o motivo de cada falha, para corrigir o que deu errado.

**Acceptance Criteria**:

1. WHEN o analyzer chama um slot de modelo THEN o sistema SHALL gravar um evento da área `modelo` com serviço, faixa de versões (de → para), provedor, modelo, endereço sem usuário, senha nem query, duração em ms e, quando houver, o status HTTP; nível `info` se respondeu, `error` com a mensagem do erro se falhou.
2. WHEN o principal falha e a análise segue pelo fallback THEN o sistema SHALL gravar um evento `warn` da área `modelo` que nomeia o provedor que falhou, o erro e o provedor que assumiu; WHEN o resto da rodada pula o principal THEN SHALL gravar um único evento `warn` por rodada, "principal pulado nesta rodada".
3. IF a resposta do modelo não é JSON válido THEN o evento de erro SHALL incluir, no detalhe, os primeiros 300 caracteres do conteúdo recebido.
4. IF a busca das releases no GitHub falha THEN o sistema SHALL gravar um evento `error` da área `github` com o repositório e o status HTTP ou o erro de rede.
5. WHEN uma análise termina sem chamar o modelo (sem repositório de notas, versão instalada desconhecida, só pré-release, mesma versão do app) THEN o sistema SHALL gravar um evento `info` da área `analise` com o motivo.
6. WHEN uma análise é gravada THEN o sistema SHALL gravar um evento da área `analise` com serviço, veredito e motivo; nível `warn` para `unverified_excerpt` e `error` para `fetch_failed`.
7. WHEN o runner pega um pedido de atualização ou rollback THEN o sistema SHALL gravar um evento `info` da área `atualizacao` com id, tipo, host e serviço.
8. WHEN um passo do pedido termina (pull, backup, recriação, health check) THEN o sistema SHALL gravar um evento da área `atualizacao` com o passo e o resultado; nível `error` quando o passo falha.
9. WHEN um pedido termina THEN o sistema SHALL gravar um evento da área `atualizacao` com o resultado e o detalhe gravados no pedido; nível `error` para `failed`, `backup_failed`, `rolled_back` e `rollback_unhealthy`, `info` nos demais.
10. WHEN uma rodada de inventário termina THEN o sistema SHALL gravar um evento `info` da área `inventario` com os hosts, a quantidade de containers, a quantidade de análises e a duração; IF a rodada falha THEN um evento `error` com a mensagem.
11. WHEN a sondagem de um host vê que ele ficou offline ou voltou THEN o sistema SHALL gravar um evento da área `host` (`warn` offline, `info` voltou); WHEN o runner recupera um pedido interrompido no início THEN SHALL gravar um evento `warn` da área `atualizacao`.
12. The system SHALL gravar cada evento com horário, nível (`info`, `warn` ou `error`), área, mensagem e detalhe opcional.
13. WHEN um evento é gravado THEN o runner SHALL também imprimi-lo no stdout como `<ISO> <NÍVEL> <área> <mensagem>`.
14. The system SHALL nunca gravar, imprimir ou mostrar em um evento o valor de `DEEPSEEK_API_KEY` ou de `GITHUB_TOKEN`, o usuário ou a senha de `OLLAMA_BASE_URL`, nem o header `Authorization`.
15. IF gravar um evento falha THEN o sistema SHALL seguir com a operação como se não houvesse log, com o mesmo resultado.
16. WHEN uma rodada de inventário começa THEN o sistema SHALL apagar os eventos com mais de 14 dias.
17. The system SHALL guardar no máximo 2000 caracteres no detalhe de um evento.

**Independent Test**: rodar `analyzePending` com um modelo que falha e ler os eventos gravados.

---

### P1: Aba "Logs" ⭐ MVP

**User Story**: Como admin, quero ver os eventos no app, sem SSH.

**Acceptance Criteria**:

18. WHEN o admin abre a aba "Logs" THEN o sistema SHALL listar os 200 eventos mais recentes, do mais novo para o mais antigo, cada um com horário, nível, área, mensagem e detalhe.
19. WHEN o admin escolhe "Só erros" THEN o sistema SHALL listar só os eventos de nível `error`, também os 200 mais recentes.
20. IF não há evento a listar THEN o sistema SHALL mostrar "Nenhum evento registrado."
21. IF uma requisição aos logs chega sem sessão THEN o sistema SHALL responder 401 sem ler nada.

**Independent Test**: gravar três eventos, abrir "Logs", ver a ordem; marcar "Só erros".

---

### P1: Analisar de novo ⭐ MVP

**User Story**: Como admin, quero refazer a análise de um serviço sem esperar o próximo inventário.

**Acceptance Criteria**:

22. WHEN o admin usa "Analisar de novo" numa linha com análise THEN o sistema SHALL responder 202, mostrar "Analisando…" na linha e registrar um evento `info` da área `analise`, "reanálise pedida por <email>".
23. WHEN o runner vê um pedido de reanálise THEN o sistema SHALL refazer a análise da faixa dessa linha com os slots salvos, uma linha por volta do laço do runner, depois de tratar qualquer pedido de atualização na fila, e gravar o resultado no lugar da análise anterior, qualquer que fosse o veredito.
24. WHEN o admin usa "Reanalisar falhas" THEN o sistema SHALL pedir a reanálise de todas as linhas cuja análise é `fetch_failed`; o botão só aparece quando existe ao menos uma.
25. IF o serviço pedido não tem nada pendente THEN o sistema SHALL responder 404 "Nada pendente para esse container." sem criar pedido.
26. WHILE uma linha tem reanálise pedida e ainda não terminada, WHEN o admin pede de novo THEN o sistema SHALL responder 202 sem criar um segundo pedido, e o analyzer SHALL chamar o modelo uma só vez para a faixa.
27. WHEN a reanálise termina THEN a linha SHALL mostrar o novo resultado e deixar de mostrar "Analisando…" sem o admin recarregar a página.
28. IF uma requisição de reanálise chega sem sessão THEN o sistema SHALL responder 401 sem criar pedido.
29. IF a reanálise falha THEN o sistema SHALL gravar `fetch_failed` na análise e os eventos de 1 a 6 com o motivo.
30. WHERE a linha está em "Só aviso" (banco de dados ou build local), the sistema SHALL oferecer o mesmo "Analisar de novo".

**Independent Test**: com o modelo falhando, ver "Análise falhou", ligar o modelo, usar "Analisar de novo" e ver o veredito; abrir "Logs" e ver os eventos.

---

## Out of scope

| Excluded | Why |
| --- | --- |
| Busca por texto, exportação, tempo real (streaming), alertas | Não pedido; a aba lista e filtra por nível |
| Logs do processo web (requisições do Next) | O pedido é sobre o que o runner faz; erros do web ficam no `docker logs web` |
| Gravar o conteúdo das release notes ou a resposta completa do modelo | Só um trecho de 300 caracteres da resposta que não é JSON (3); notas podem ser grandes |
| Configurar o nível de log ou a retenção na tela | Retenção fixa em 14 dias (Q4) |
| Cancelar uma reanálise em andamento | Não pedido |


## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Quando a reanálise falha de novo, o resultado substitui a análise anterior | Substitui, mostrando "Análise falhou" | É o estado real e o log explica o motivo | y - Q5 |
| Nome e posição da aba e do botão em lote | Aba "Logs" depois de "Configurações"; "Reanalisar falhas" no cabeçalho de "Pendentes", só quando há linha com "Análise falhou" | Segue o padrão das abas; fica junto do que refaz | y - Q6 |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 onde os logs aparecem: "Aba Logs + docker logs (Recomendado)" - criteria 13, 18
- Q2 o que registrar: "Análise: cada chamada ao modelo, Análise: busca das notas no GitHub, Atualizações e rollbacks, Inventário e hosts" - criteria 1 a 11
- Q3 botão de reanálise: "Por linha + 'Reanalisar falhas' (Recomendado)" - criteria 22, 23, 24
- Q4 retenção: "14 dias (Recomendado)" - criteria 16
- Q5 reanálise que falha substitui a anterior: "Aprovado, pode implementar" (aprovando a recomendação apresentada) - criteria 29; Assumptions
- Q6 nome da aba e posição do botão em lote: "Aprovado, pode implementar" (aprovando a recomendação apresentada) - criteria 18, 24; Assumptions
- Q0 pedido original: "O olla está como principal, sendo assim, quero o seguinte, crie logs no app. QUero logs para saber tudo o que esta acotencendo para corrigir. Além disso, quero um botao para fazer a busca denovo, analise ocm ia dnv" - criteria 1 a 17, 22 a 30

## Differences from the source

None - o pedido não vem com captura de tela; a imagem enviada mostra o problema (linhas "Análise falhou"), não um design a seguir.

## Sources

- Mensagem do usuário, 2026-12-12: "crie logs no app. QUero logs para saber tudo o que esta acotencendo para corrigir. Além disso, quero um botao para fazer a busca denovo, analise ocm ia dnv" - escopo
- Captura de tela do dashboard com três linhas "Análise falhou, tentaremos de novo" (Backrest, Homepage, Metube) - evidência do problema, não-binding (não é um design)
