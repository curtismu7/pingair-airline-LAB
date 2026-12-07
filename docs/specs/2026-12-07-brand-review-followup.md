# Brand-test follow-up spec

**Status:** agreed **Owner:** curtismu7

## Goal
Restore the protections weakened by #55 without undoing the intentional PingAir brand or literal repository rename.

## Acceptance criteria
1. Server tests scan `README.md`, `CLAUDE.md` and `video/captions.md`; the two retained tenant object names are exempted, plus the exact historical repository-rename note and old-project stop command only. `video/SCRIPT.md`, other video history and releases stay excluded.
2. A test fixture containing `AirGuard Airlines` fails the retired-name scan; `readable` omits protected ids and honors its JSON replacer without turning missing object properties into literal text.
3. `loadCast(f)` explicitly covers malformed JSON and an unknown/`__proto__` vertical on an existing valid JSON file; non-airline cast values equal their original literals and old flight prefixes remain rejected.
4. Both `README.md` and `CLAUDE.md` retain the `airguard-LAB` / `meridian-air-LAB` historical note; README has the literal `docker compose -p airguard-lab down` command. The tested server command includes `src/brand/*.test.mjs`.
5. All web callers use canonical `web/src/brand/`, whose pinned bytes are verified. Real tests stay intact, test-binding conditions are unchanged and no tenant call occurs.

## Unhappy paths
Missing or malformed cast files, unknown verticals and nullish values fall back safely; retired names, `airguard.example` and retired flight numbers fail tests.

## Out of scope
Literal repo/compose renames, privileged scopes/tool IDs, historical video/release records, lab-proxy `PORT=0` work, gateway checks, tenant calls and deployment.

## Verification plan
Focused tests red on untouched #55 merge, full isolated tests/build, pin/drift/CSS/UI/conformance/attribution checks, browser proof with stubbed responses, independent exact-patch review. No force-push or merge. Existing owner live Real state is carried forward, not re-approved here.
