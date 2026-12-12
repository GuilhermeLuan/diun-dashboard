# llm-base-url verification

verified_sha: 11eca5d9386f8ed1da4cc00818f0a83695f3ba9e
**Verdict**: PASS
**Proofs**: `proofs.md` at 11eca5d9386f8ed1da4cc00818f0a83695f3ba9e (the file itself records HEAD c8f46f0; the only later commit adds proofs.md, no code)
**Verifier**: independent sub-agent (author != verifier)

## Findings

None - probe run at HEAD: analyzePending with saved Ollama primary + DeepSeek fallback and the Ollama reply content set to `null`, `[]`, `"x"`, `{}` (only `null` behaved unexpectedly, see Notes). Read against the spec: N1-N5 (key header only built for deepseek in `headers`, DeepSeek URL a constant, `settingsView` returns no key, `model` taken from the answering slot), LLM-05/08/19 slot walk, LLM-09 trailing slash, LLM-15/17 routes.

## Notes

- If the primary replies with valid JSON whose content is the literal `null`, `verifyVerdict` throws outside `askModel`, so the row is `fetch_failed` with model null and the fallback is never tried (probe output: `[["unknown","fetch_failed",null]]`, only the Ollama URL called). `[]`, `"x"` and `{}` go to `unverified_excerpt` with the primary's model, no fallback, as LLM-07 says. The spec's LLM-04 list names "not JSON", not wrong-shape JSON, so this is a note, not a Major.
- `saveSettings` runs its inserts through `db` inside `db.transaction`; works with the synchronous better-sqlite3 driver, but is only atomic because of that.
- `listModels` and the models route trust `data[].id` shape; a malformed 200 body throws and shows the LLM-13 message, which is the intended fallback.
