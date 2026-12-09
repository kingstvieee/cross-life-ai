# SIE 2.0 migration ledger

| Window | Change | Branch / commit | Reversible | Evidence |
|---|---|---|---|---|
| H01 | Baseline frozen at `c190f00` | sie-2.0 | n/a | baseline.json |
| H02 | Asset manifest (41), rollback route | sie-2.0 | yes | asset-manifest.json, rollback.md, isolated restore: 0 drift |
| H03 | Component registry + layer ADR (proposed) + CI check | sie-2.0 | yes (docs/scripts only) | component-registry.json, sie-registry.test.mjs |

Component accounting (H03): historical IDs found 805 / 805 · missing 0 · new 0 · layer from evidence 50 · unassigned 755 · dispositions assigned 0 (all `unreviewed`) · migrated 0 · certified 0.

| H04 | Default-deny policy gate `backend/sie_policy.py`, flag `SIE_POLICY_ENFORCE=1` (off by default), applied to `DELETE /connections/{provider}` only | sie-2.0 | yes (unset flag = old path) | `backend/test_sie_policy.py` 13 cases + provider suite: 39 pass |

H04 exit gate: permitted, unlisted-action, missing-bearer, expired, revoked, orphan-user, demo, direct-bypass and flag-off tests all pass. Audit receipts are in-memory only (persistence is not done; unknown is not a pass). Scope: one route. No other route is gated.

| H05 | Typed plan/authorize/execute/verify runner `backend/sie_runtime.py`, flag `SIE_RUNTIME_ENABLE=1` (off by default), read-only actions only, idempotent receipts | sie-2.0 | yes (module not imported by server) | `backend/test_sie_runtime.py` 7 cases: disabled, read-only workflow, effect refused, policy denial, retry no duplicate, key reuse 409, empty plan |

H05 limits: receipts are in-memory (lost on restart); no effectful action is registered; no production route calls the runner yet.

| H06 | SANCTUARY adapter `backend/sie_sanctuary.py`: prerequisite probe + `generate()` that can only refuse | sie-2.0 | yes (module not imported) | `backend/test_sie_sanctuary.py` 6 cases incl. outage simulation, real-env probe = unavailable |

H06 finding: no local model weights, no licence record, no local runtime exist in the repo or this environment. SANCTUARY is **disabled, not installed**. Offline capability is **not demonstrated**. Needs from founder: choice of model + licence review + a device to test on.

| H08 | Portal matrix `scripts/sie-portal-matrix.mjs` -> `docs/sie/portal-matrix.json`; hash-drift test | sie-2.0 | yes (script + doc) | `frontend/tests/sie-portal-matrix.test.mjs`: 10/10 pinned master hashes match files |

H08 findings: 10 of 10 portals have a pinned master with matching hash (0 drift). DIGGITSTAAR is staged by the Codemagic step (size + sha256 checked). DIGGITSTAAR has **no depth-relief entry** (flat projection) and no Tripo piece (it has a console GLB). STAAR Work has no Tripo piece. Device verification of every portal: **unknown** (founder gate).

| H09 | Full local verification run; defect ledger | sie-2.0 | n/a | handoff.md: FE 649/665 (16 skipped), BE 1135 pass (25 skipped), tsc 0, eslint 0 errors/129 warnings |
| H10 | Handoff and verdict **PARTIAL** | sie-2.0 | n/a | docs/sie/handoff.md |
