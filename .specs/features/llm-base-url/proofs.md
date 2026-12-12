# llm-base-url proofs

**HEAD**: c8f46f0
**Tree**: clean
**Shell**: /opt/homebrew/bin/bash -o pipefail
**Result**: 21 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| LLM-01 | `run all` | pass |
| LLM-02 | `run all` | pass |
| LLM-03 | `run all` | pass |
| LLM-04 | `run all` | pass |
| LLM-05 | `run all` | pass |
| LLM-06 | `run all` | pass |
| LLM-07 | `run all` | pass |
| LLM-08 | `run all` | pass |
| LLM-19 | `run all` | pass |
| LLM-09 | `run all` | pass |
| LLM-10 | `run all` | pass |
| LLM-11 | `run all` | pass |
| LLM-12 | `run all` | pass |
| LLM-13 | `run all` | pass |
| LLM-14 | `run all` | pass |
| LLM-15 | `run all` | pass |
| LLM-16 | `run all` | pass |
| LLM-17 | `run all` | pass |
| LLM-18 | `run all` | pass |
| Build | `npx tsc --noEmit` | pass |
| Build | `npx vitest run --reporter=verbose` | pass |

## Output

`Run all` - exit 0

```
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-14 saves through PUT, answers the message and GET reads it back 26ms
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-17 answers 400 'Escolha um modelo.' and writes nothing 8ms
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-12 lists the models the provider answers 9ms
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-13 answers 502 with the message when the models cannot be listed 8ms
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-12 answers 400 for an unknown provider or one without credential, without calling out 7ms
 ✓ tests/unit/llm-routes.test.ts > LLM settings routes > LLM-16 never returns the DeepSeek key 9ms
 ✓ tests/unit/llm-copy.test.ts > model copy > LLM-18 says 'O modelo' where the page title and the update dialog used to say 'O DeepSeek' 4ms

 Test Files  5 passed (5)
      Tests  40 passed (40)
   Start at  11:09:54
   Duration  4.44s (import 73%, tests 23%, transform 2%, worker 1%)

    Isolate  5 workers spawned · ~177ms startup each (spawn + environment, per file)
             at least ~710ms faster with isolate: false — reuses workers across files instead of one per file
```
