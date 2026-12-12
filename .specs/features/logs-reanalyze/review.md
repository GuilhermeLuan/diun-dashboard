verified_sha: 1d52344182d336d65c69fd9a328b91348fd3a0c1

# Review: logs and "Analisar de novo"

Verdict: the build does what the request and the plan ask, with one confirmed gap (below). `npx vitest run` passes (170 tests) and `tsc --noEmit` is clean. I did not open the running app: port 3100 is held by another project and I did not start a second copy, so the Logs tab and the buttons were checked by reading the code and tests only.

## Findings

1. A row that shows "Analisando…" after "Analisar de novo" is still in the "Atualizar seguros" batch, on its old verdict.
   - Why it matters: the plan's Q5 reply says a re-analysis replaces the earlier verdict, "mesmo quando a anterior era seguro ou breaking", so the old verdict is in doubt. The row's own button treats the "Analisando…" state as needing the extra confirmation (`needsConfirm = verdict !== "safe"`). The batch (`safeTargets` in `src/lib/candidates.ts:140`) reads `r.analysis.verdict` and ignores `reanalyzing`, so the batch skips that confirmation.
   - Probe: `/private/tmp/claude-501/s/755148927725/scratchpad/review-probes/safe-batch.probe.ts`. Input: one container with a `safe` analysis, then `requestReanalysis`. Result: `reanalyzing = ['immich/immich-app/immich']` and `safeTargets = [{"container":"immich","host":"init01"}]`. The probe expected an empty list and failed.
   - I removed the probe file from the repository after the run.

`differs` rows: none. The plan has no captures to match.

## Notes

- The Logs tab, "Analisar de novo" and "Reanalisar falhas" were not exercised in a browser; the unit and e2e tests cover them, but I did not run the e2e suite.
- If the Ollama user or password is very short (for example `a`), `redact` replaces every occurrence of that string in every log line. This only garbles the logs, and the plan's mechanism says as much.
- A token in the path or query of the Ollama URL is not redacted. This is a documented shortcut in `src/lib/logs.ts`.
- `pruneLogs` runs only at the start of an inventory round, as the plan says. If the runner never starts a round, nothing is pruned.
- A failed re-analysis overwrites a previous good verdict with `fetch_failed`. This is what Q5 approved.
- If an inventory round and a queued re-analysis both hit a `fetch_failed` row, the model can be called twice for that range. Criterion 26 only covers two clicks, so this is not a break.
- The re-analysis branch of the runner loop only runs when no update is queued, no inventory is due and no host probe is due. A steady stream of requests could delay the probe by one row per turn. This is minor.
- The error when the GitHub release list cannot be parsed or selected is not logged with its cause. Only the final `fetch_failed` event is written. Criterion 4 covers the HTTP and network cases, which are logged.
- The Logs page does not refresh by itself. The plan does not ask for it.
