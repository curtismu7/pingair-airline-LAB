# PingAir Console pilot integration spec
**Status:** draft  **Owner:** curtismu7

## Goal
PingAir opens on the published shared Console. Its existing chat controls Mock or stubbed-Real runs and Show details exposes the existing Agent + Evidence page, retaining the conversation and run.

## Acceptance criteria
1. Vendor the complete `agent-run` kit at AI-DEMO-Standalone `origin/main` commit `8241392c8c0f0657167cf495f2872c9dbca4a7e9`, without edits, plus its required sibling folders and exact `elkjs` / `motion` pins. Pin checks pass. The Console receives the lab's named `delegation-chain` diagram data before a run, with responsive layout left to the kit.
2. Rendering the ordinary lab opens Console. Preset text is committed to the controlled composer and sent exactly once; typed text sends once; blocked/busy presets send nothing. A deferred stubbed-Real request proves a second preset does not dispatch a second request.
3. Show details opens the same existing agent/evidence implementation, including its tabs, rails, config, use-case inputs, sign-in and run history. Returning to Console preserves the mounted controller, draft and run; no second chat or evidence cursor is introduced.
4. Console evidence is exactly the prepared existing result: revealed hops govern Activity, topology and Active Tokens; no empty/failed result manufactures data. Source identity and token-viewer behavior come from the shared kit.
5. Mock/stubbed-Real integration tests fail before the integration and pass after it; full tests, build, doctor, `check-agent-standard`, and independent exact-diff review pass.
6. Chromium against temporary Mock and stubbed-Real servers on free loopback ports proves Console, Details round trip, auto-submit, actual run topology/passports/refusal state and no horizontal overflow at 1600 and 375px in light and dark. Both modes' screenshots are inspected; no live tenant request, deployment or running-container restart.

## Unhappy paths
- Blank input, duplicate preset clicks and busy controller: no request.
- Slow/failing request: existing error/retry semantics and evidence source remain; no mock result is promoted to Real.
- Unavailable catalog/storage: existing safe handling remains; empty Console carries no invented evidence.
- Shared-kit defect: report it; do not patch the vendored file.
- **Known upstream wording limitation:** the pinned kit's `actorOf("llm", true)` inherits Mock's `never: "any token or secret"`. PingAir's earlier Lab-only wording was `the customer's tokens`. The kit's actor cards call `actorOf` directly and expose no actor-text adapter, so this pilot preserves the vendored behavior; a safe fix needs an upstream consumer adapter, not a local render patch or an unused adapter.
- **Named-document / run boundary:** the pre-run, reset and mode-empty Console graph is loaded by name from the existing `delegation-chain` diagram document, with no invented run evidence. During a run the same document supplies neutral actor names (`gw` / `az` are only aliases for `gateway` / `authorize`) and any actual run-only actors are joined by id; every non-skipped hop supplies one `h<n>` route and its passport evidence, including repeated routes. `poppyFlow` stays false, so PingAir's cast never opts into Poppy-only placement.
- **Static conformance boundary:** the pinned checker reads consumer JSX and cannot see `AgentRunLayout`, the evidence column, or `onStartOver` through the `ConsoleViews` composition. PingAir also retains its existing `TopMenu` and `.shell-*` layout rather than replace its approved header for this pilot. Browser behavior is verified independently; these structural findings are not represented as green static checks.
- **Known upstream phone-diagram limitations:** at 375px, node details are scaled with the topology and are too small for comfortable reading. The diagram-height resize separator can also overlap the Fit View button's pointer hit target; keyboard focus + Enter activates it. These observations come from the pinned kit with unmodified CSS, so this pilot reports rather than locally patches them.

## CI integration remediation (2026-12-09)
- The privacy guard rejects files in `video/assets` and `.data/e2e-screenshots` regardless of extension, rather than treat every PNG elsewhere as a screenshot. A focused temporary-index test proves both capture paths are caught while the two shipped Ping logo assets are untouched. Required kit assets remain byte-identical.
- The browser driver uses shipped pingair-owned `AgentColumn` controls and shared header buttons. It verifies a keyboard activation of disabled hosted Real makes no request, Real stubbed sign-in and Mock return still work, and the retained Details Sequence follows its current explicit actor-strip/progress API rather than the outdated absent-widgets assertion. Sign-in geometry checks the actual row or phone-sheet account action, not the other shell's absent sign-in slot; phone mode and sign-in use the shipped `sheet-*` controls. Agent, Evidence and navigation checks remain intact.
- No spec expansion: this repairs the two CI regressions only. Full tests/build/doctor and real-browser evidence precede exact-diff review and publication.

## Review follow-up (2026-12-09)
- Re-vendor the complete kit from `origin/main` `8241392c8c0f0657167cf495f2872c9dbca4a7e9`, including its own hash pin, byte-for-byte; re-run its view-switch tests. The kit still exposes rendered `ViewSwitch` elements through `onViewChange`, not a destination-selection API. No supported imperative selector alternative appears in its README; report that integration limitation rather than modify the kit.
- Pass `graph={consoleGraphOf(consoleDiagram, run.hops)}` to `ConsoleViews`; load the existing `delegation-chain` through the same `/api/diagram` endpoint Details uses, cancel late vertical changes, and show an honest load error rather than invent graph data. Integration fixtures mirror the server's transformed diagram document (`nodes`, `edges`, `steps`), so the existing Details Diagram page remains valid while Console sees all six named actors.
- A remembered or explicit Story choice intentionally remains a Details walkthrough. Direct `#agent` remains Details. Preserve this behavior and its tests, not the overturned Console-first suggestion.
- `run.mode` continues to come from the recorded run (`mock` or the recorded Real representation), not the workspace `/api/info` mode.
- Re-run the full local gate and production Chromium at 1600px and 375px in light and dark, including the neutral zero-hop graph, ordinary and refused run evidence, Details return, hosted refusal and all four stubbed-Real viewport/theme combinations. Compare numbered hop edges, actor states and passport evidence with the captured API run, and inspect fresh pre-/post-run screenshots before exact-diff independent review and normal push. PR #62 remains draft. The replacement focused integration run is 55 passing / 1 intentional skip; final local verification is 444 server tests, 1,325 web tests / 2 intentional skips and 135 script tests / 1 canonical-only skip. Production build/doctor, 120-file exact source-and-pin verification and 349/349 Chromium checks pass. Fresh Mock and stubbed-Real screenshots show the six-actor neutral graph, run-only actors and actual refusal states, with no horizontal overflow; the undersized desktop fit and tiny phone topology/control crowding are the upstream limitations above, not locally patched.

## Out of scope
Live tenant calls, a hand-built Console, changes to the shared kit/source repo, merges, submodule pins, deployment, container actions, unrelated UI redesign.

## Protected / must not break
Existing details behavior, auth/sign-in reservation, Mock/Real boundary, lab-proxy handling, Story, catalog, rails, Quick Config, Prompt Presets categories, run history and Snapshot/lab-link behavior.

## Verification plan
Run server tests, web tests and script tests sequentially locally because the Air is unavailable. Then build, doctor, vendor/conformance checks with the standalone checker on this lab, exact-diff review, and an isolated Mock Chromium screenshot suite. Owner/coordinator retains merge/deploy authority; #62 remains draft.
