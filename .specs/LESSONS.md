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

### L-007 - A rule about the latest request of a unit must compare by the unit's members, not by the container name the request carries, and its test needs a unit with two containers.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `lib/rollback` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C15 (lib/rollback)
- last seen: 2026-12-06T15:27:38Z

### L-008 - A second read of existing data for a new field must keep the stored row when that read fails, and the test must cover the failing read, not only the successful one.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `runner/analyzer` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C4 (runner/analyzer)
- last seen: 2026-12-06T15:27:38Z

### L-009 - A fake that throws where the real adapter swallows errors makes a failure branch look covered; test the real adapter's distinction between not found and unreachable.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `runner/docker` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C28 (runner/docker)
- last seen: 2026-12-06T15:27:38Z

### L-010 - When Surface lists a status for a route, a criterion and a test must name it; host_unreachable was listed for the rollback route and built nowhere.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `api` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C20 (api)
- last seen: 2026-12-06T15:27:38Z

### L-011 - Assert pruning by the exact list removed and the measure step by its call, not by toContain of one element.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `runner/executor` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C45 (runner/executor)
- last seen: 2026-12-06T15:27:38Z

### L-012 - A gesture that opens a confirm is proven by accepting it and reading its effect, not by dismissing it.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `e2e` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C9 (e2e)
- last seen: 2026-12-06T15:27:38Z

### L-013 - A rule that a cited fragment must appear literally in the text needs a minimum length, since a single character always appears.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `lib/analysis` · harmful: 0
- features: notes-rollback-remote-host
- evidence: C1 (lib/analysis)
- last seen: 2026-12-06T15:27:38Z

### L-014 - Two captures of one component must be drawn with the same copy before the plan binds them; a different label in one is a departure the user has to rule on.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `screens` · harmful: 0
- features: notes-rollback-remote-host
- evidence: captures/security-mark.png (screens)
- last seen: 2026-12-06T15:27:38Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
