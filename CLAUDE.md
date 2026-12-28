# StayFinder affiliate integration

A home assignment: offer a hotel partner (StayFinder) inside a mock AI browser, send users there through our server, and record the bookings the partner reports back. Judged as production code, and on reasoning. The author must be able to explain every line, so prefer simple, readable code.

## Read before working

1. `docs/brief.md`: what the assignment requires, and the partner's fixed contract.
2. `docs/design-decisions.md`: what was decided, why, and what was rejected.
3. `docs/architecture.md`: folders, APIs, tables, settings. The contract between tasks.
4. `docs/tasks/BOARD.md`: tasks and status.

If they conflict: brief, then design decisions, then architecture. Report the conflict.

## Roles

- **David** owns the project, decides design questions and merges PRs.
- **Coordinator** (the main thread) owns `docs/` and the board, approves plans, reviews PRs and relays questions to David.
- **Builders** each implement one task by following `.claude/agents/builder.md`.

## Rules for everyone

- Don't reopen a decided question or add unrequested features. Raise it with the coordinator.
- Code in `backend/fake_stayfinder` and `backend/app` never imports from the other. They talk only over HTTP.
- Shared offer code never names a partner or a detail such as `dest`. Partner specifics live in `backend/app/partners/`.
- Notification values are signed and stored exactly as received. Never reformat `amount`.
- Test-only code in our app stays in `backend/app/test_tools/`.
- Never merge a PR or push to `main` unless you are the coordinator updating `docs/` or `.claude/`.
