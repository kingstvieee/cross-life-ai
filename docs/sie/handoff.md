# SIE 2.0 handoff (branch `sie-2.0`, baseline `c190f00`)

**Verdict: PARTIAL.** Staging-only, production unchanged, nothing here is on a physical iPhone, no CI run exists for this branch.

## What exists (all additive, all reversible by deleting the file or leaving the flag unset)
| Window | Deliverable | Flag | Tested |
|---|---|---|---|
| H01 | baseline.json frozen at c190f00 | - | yes |
| H02 | asset-manifest.json (41 assets), rollback.md | - | isolated restore, 0 drift |
| H03 | component-registry.json (805 ids), layer ADR (proposed), `scripts/sie-registry.py` | - | yes |
| H04 | `backend/sie_policy.py` default-deny gate on `DELETE /connections/{provider}` only | `SIE_POLICY_ENFORCE=1` | 13 cases |
| H05 | `backend/sie_runtime.py` read-only plan/authorize/execute/verify, idempotent | `SIE_RUNTIME_ENABLE=1` | 7 cases |
| H06 | `backend/sie_sanctuary.py` offline adapter: probe + refuse | `SANCTUARY_ENABLE=1` | 6 cases |
| H07 | `backend/sie_capabilities.py` scoped capabilities, correlation IDs, tenant filter | none (library) | 5 cases |
| H08 | `scripts/sie-portal-matrix.mjs` -> `portal-matrix.json` | - | hash-drift test |

None of the new backend modules is imported by `server.py` except the H04 gate inside the provider route, which is inert unless the flag is set.

## H09 evidence (local runs, 2026-12-09; no CI run IDs because no Codemagic build was started for this branch)
- Frontend: 665 tests, 649 pass, 0 fail, **16 skipped** (not passes: browser-interaction and private-geometry checks that did not run).
- `tsc --noEmit`: exit 0. ESLint: 0 errors, **129 warnings** (unchanged known debt).
- Backend: 1135 pass, 0 fail, **25 skipped** (need a real MongoDB: persistence, crash recovery, trust-log concurrency, notices, vault; **not exercised**).
- Defect found: the first backend run showed 44 failures + 1 collection error. Same 44 on the frozen baseline, so not caused by SIE. Cause: `pytest-asyncio` was missing in this environment. Installed; failures gone. Confirm `pytest-asyncio` is in the real CI image.
- Registry validate: 805 ids, 0 errors. Component accounting unchanged from H03: 805 found, 755 unassigned, 0 certified.

## Not done / unknown (do not read as pass)
1. Physical iPhone test of any portal, the Guardian, or anything in this branch: **not done** (founder gate).
2. Founder final authorization: **not given**.
3. Independent security review: **not done**. H04 is a first gate on one route, not a security certification.
4. SANCTUARY offline: **no model, licence, or runtime exists**. Not demonstrated.
5. MongoDB-backed behaviour (25 skips): **not exercised**. No staging DB snapshot exists, so no schema or data change was made.
6. Receipts and audit lists are in memory only.
7. DIGGITSTAAR has no depth relief; STAAR Work has no Tripo piece.

## Decisions needed from Steven (none spent, CAD $0 incremental)
1. Model and licence for SANCTUARY, and a device to test on.
2. Approve a Codemagic build of `sie-2.0` plus `integration/b271-ios` (uses build minutes) to get real CI run IDs.
3. A disposable MongoDB for staging so the 25 skipped tests can run.
4. Whether the independent security reviewer is a person or a separate review pass.

## Rollback
Delete `backend/sie_*.py`, the four `test_sie_*.py` files and revert the 6-line change in `backend/provider_connections.py`; or leave all flags unset (the default).
