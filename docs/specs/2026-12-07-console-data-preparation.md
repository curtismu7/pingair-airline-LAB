# Console data preparation spec

**Status:** implemented; Console wiring blocked on the coordinator-named kit (2026-12-08)  **Owner:** curtismu7, through the authorized section-2B handoff

This addendum implements the Console-first standard at `AI-DEMO-Standalone/docs/specs/2026-12-07-console-first-standard.md`; it does not replace that contract.

## Goal
Prepare run-backed data and categorised preset prompts for a later shared `ConsoleViews`, while leaving today's Agent + Evidence page and its run behavior unchanged.

## Acceptance criteria
1. `GET /api/prompts` keeps every catalog prompt text and existing field, and each prompt also carries a category from the catalog's current track labels. No category or prompt is invented from free text; two different tracks never share a label.
2. A single web adapter accepts the existing run response and returns a reference-equal `run` plus `traceId`, `traceparent`, `mode`, and an explicit `empty` state. `mode` is the mode that ran: a gated Mock run made while Real is selected stays `mock`, preserving its `realGate` reason. Its `run.hops`, `run.tokens`, per-hop request/response, traceparents and refusal/decision objects are exactly the response's objects; the adapter never manufactures or decorates evidence.
3. Mock HTTP coverage proves the categorised prompts and existing full run record remain compatible. A full-Real HTTP test against only the loopback PingOne and gateway fakes proves the adapter preserves the Real hops, raw teaching tokens and trace record without exposing secrets. These Real assertions exercise `real.js` and `app.js` branches; removing those branches makes them fail.
4. The existing Details run view and the PR #60 shared-lab-proxy Real acceptance/refusal tests remain unchanged and pass.

## Unhappy paths
- No selected or completed run: `empty` is true, `run` is null, and there are no hops or tokens.
- A missing API prompt list: the page retains its current empty-list fallback.
- A refused or not-run Real hop: its recorded verdict/source and reason remain present; no successful replacement is generated.
- No run tokens: the array remains empty; no sample token is added.
- Malformed or missing run data: only the explicit empty state is allowed; no token, trace id or traceparent is invented.

## Out of scope
Console or consumer JSX/CSS, default-view changes, Classic, dependencies, Privilege objects, live Real calls, deployment and container rebuild/restart. `ConsoleViews` wiring waits for the coordinator-named committed kit publication; absent that, this preparation stops with `BLOCKED: kit, ConsoleViews not published`.

## Protected / must not break
Details and conversation behavior; one run per send; Mock/Real honesty; token redaction; host/origin and proxy guards; sessions, reset and run history; PR #60 proxy compatibility.

## Verification plan
Write Mock, full-Real fake and adapter regressions first and record their red result. Implement only the smallest adapter and categorisation helpers, then run focused tests, the complete test/build/doctor and security/pin checks with an isolated Mock environment. Use the Air when reachable and below its load limit; otherwise document one-command-at-a-time local fallback. Obtain independent review of the exact saved diff. Open a draft PR with counts and the kit blocker; no browser Console proof is possible until the kit is published.
