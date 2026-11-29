# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

_none_

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - When a worker writes a done status that a UI polls, refresh derived state before writing done, and test that order rather than flipping both at once.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `runner` · harmful: 0
- features: diun-dashboard
- evidence: C39 (runner)
- last seen: 2026-11-29T17:57:24Z

### L-002 - Compose image tags can be ${VAR} interpolations; never rewrite them by splitting on the last colon.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `runner` · harmful: 0
- features: diun-dashboard
- evidence: C32 (runner)
- last seen: 2026-11-29T17:57:24Z

### L-003 - A tie-break test needs a case where the two candidate sort keys disagree, or it passes for either key.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `rules` · harmful: 0
- features: diun-dashboard
- evidence: C23 (rules)
- last seen: 2026-11-29T17:57:24Z

### L-004 - Keep limits and comparisons in a pure function the tests call at the boundary, not behind a fake that throws a ready-made error.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `runner` · harmful: 0
- features: diun-dashboard
- evidence: C35 (runner)
- last seen: 2026-11-29T17:57:24Z

### L-005 - Check every value a binding capture draws against the criteria before approval; a criterion that renders differently from the capture surfaces only at verification.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `plan` · harmful: 0
- features: diun-dashboard
- evidence: AC21 (plan)
- last seen: 2026-11-29T17:57:24Z

### L-006 - A retry rule tied to a schedule must not also run on the idle tick; rate-limited APIs turn that into an outage.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `runner` · harmful: 0
- features: diun-dashboard
- evidence: C47 (runner)
- last seen: 2026-11-29T17:57:24Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
