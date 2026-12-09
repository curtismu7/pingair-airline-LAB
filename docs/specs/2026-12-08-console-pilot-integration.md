# PingAir Console pilot integration spec
**Status:** draft  **Owner:** curtismu7

## Goal
PingAir opens on the published shared Console. Its existing chat controls Mock or stubbed-Real runs and Show details exposes the existing Agent + Evidence page, retaining the conversation and run.

## Acceptance criteria
1. Vendor the complete `agent-run` kit at AI-DEMO-Standalone commit `008fc8cadc89b176d019bdecf0924ee0d7c76e40`, without edits, plus its required sibling folders and exact `elkjs` / `motion` pins. Pin checks pass.
2. Rendering the ordinary lab opens Console. Preset text is committed to the controlled composer and sent exactly once; typed text sends once; blocked/busy presets send nothing. A deferred stubbed-Real request proves a second preset does not dispatch a second request.
3. Show details opens the same existing agent/evidence implementation, including its tabs, rails, config, use-case inputs, sign-in and run history. Returning to Console preserves the mounted controller, draft and run; no second chat or evidence cursor is introduced.
4. Console evidence is exactly the prepared existing result: revealed hops govern Activity, topology and Active Tokens; no empty/failed result manufactures data. Source identity and token-viewer behavior come from the shared kit.
5. Mock/stubbed-Real integration tests fail before the integration and pass after it; full tests, build, doctor, `check-agent-standard`, and independent exact-diff review pass.
6. Chromium against a temporary no-credential Mock server on a free port proves Console, Details round trip, auto-submit and no horizontal overflow at 1600 and 375px in light and dark. Screenshots are inspected; no live Real request, deployment or running-container restart.

## Unhappy paths
- Blank input, duplicate preset clicks and busy controller: no request.
- Slow/failing request: existing error/retry semantics and evidence source remain; no mock result is promoted to Real.
- Unavailable catalog/storage: existing safe handling remains; empty Console carries no invented evidence.
- Shared-kit defect: report it; do not patch the vendored file.
- **Known upstream wording limitation:** the pinned kit's `actorOf("llm", true)` inherits Mock's `never: "any token or secret"`. PingAir's earlier Lab-only wording was `the customer's tokens`. The kit's actor cards call `actorOf` directly and expose no actor-text adapter, so this pilot preserves the vendored behavior; a safe fix needs an upstream consumer adapter, not a local render patch or an unused adapter.
- **Known upstream empty-graph limitation:** pinned `ConsoleViews.jsx` renders its empty-run message instead of `TopologyView` when a run has zero hops. A neutral pre-run diagram would therefore require invented hops or an upstream empty-graph API; this pilot shows genuine run-derived evidence only.
- **Static conformance boundary:** the pinned checker reads consumer JSX and cannot see `AgentRunLayout`, the evidence column, or `onStartOver` through the `ConsoleViews` composition. PingAir also retains its existing `TopMenu` and `.shell-*` layout rather than replace its approved header for this pilot. Browser behavior is verified independently; these structural findings are not represented as green static checks.
- **Known upstream phone-diagram limitations:** at 375px, node details are scaled with the topology and are too small for comfortable reading. The diagram-height resize separator can also overlap the Fit View button's pointer hit target; keyboard focus + Enter activates it. These observations come from the pinned kit with unmodified CSS, so this pilot reports rather than locally patches them.

## CI integration remediation (2026-12-09)
- The privacy guard rejects files in `video/assets` and `.data/e2e-screenshots` regardless of extension, rather than treat every PNG elsewhere as a screenshot. A focused temporary-index test proves both capture paths are caught while the two shipped Ping logo assets are untouched. Required kit assets remain byte-identical.
- The browser driver uses shipped pingair-owned `AgentColumn` controls and shared header buttons. It verifies a keyboard activation of disabled hosted Real makes no request, Real stubbed sign-in and Mock return still work, and the retained Details Sequence follows its current explicit actor-strip/progress API rather than the outdated absent-widgets assertion. Sign-in geometry checks the actual row or phone-sheet account action, not the other shell's absent sign-in slot; phone mode and sign-in use the shipped `sheet-*` controls. Agent, Evidence and navigation checks remain intact.
- No spec expansion: this repairs the two CI regressions only. Full tests/build/doctor and real-browser evidence precede exact-diff review and publication.

## Out of scope
Live tenant calls, a hand-built Console, changes to the shared kit/source repo, merges, submodule pins, deployment, container actions, unrelated UI redesign.

## Protected / must not break
Existing details behavior, auth/sign-in reservation, Mock/Real boundary, lab-proxy handling, Story, catalog, rails, Quick Config, Prompt Presets categories, run history and Snapshot/lab-link behavior.

## Verification plan
Run server tests, web tests and script tests sequentially locally because the Air is unavailable. Then build, doctor, vendor/conformance checks with the standalone checker on this lab, exact-diff review, and an isolated Mock Chromium screenshot suite. Owner/coordinator retains merge/deploy authority; #62 remains draft.
