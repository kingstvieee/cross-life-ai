# B265 delivery record

Branch `integration/b263-consolidation`, head commit recorded in the bundle. It is a fast-forward of `origin/main` (0a0ca51): 0 commits behind and 28 ahead. PR #181 and the draft PRs were not touched.
Status: **internal review build. Not certified.** `productionApproved=false`, `physicalIphoneCertified=false`. Nothing in this build was run on a physical iPhone or Apple Watch.

## What B265 contains
| Area | Result | Where |
|---|---|---|
| Security patch (B264 Residence hardening) | All 10 files applied, 22 adversarial tests; focused backend 37/37 and frontend 10/10 | 753ce6b |
| 56 new room tools | Backend tools with typed panels; 108 tests | 351e918, 92aa634 |
| Corrected control registry | 119 controls from the locked room masters (99 tool, 18 provider-required, 2 nav); scene hit areas, native handler and `/room-tools` params | `docs/release/b265-locked-control-registry.json`, `frontend/lib/staarwardd/room-controls.ts`, `frontend/scene-src/room-controls.js` |
| Guardian across every room | 87 tools in 10 rooms, including STAAR Work (5) and DIGGITSTAAR (5). They share one execution path: room grant, explicit approval, receipt, then an independent re-read. Rejected inputs now close the receipt as `failed`. | 8e8f7fe, c36df78; `backend/test_guardian_b265.py` (72) |
| Architecture | B264's seven placed models have been reconciled. Scale is now based on real-world sizes, and 4 more set pieces were added, for 11 models in 8 rooms. Each was verified from walking viewpoints. | `docs/release/b265-architecture-verification.md` |
| Regression | 10 rooms were run individually against the locked masters: 13/13 each, with per-room logs | `docs/release/b265-evidence/regression/` |
| Component recovery | 805 IDs: 761 with a recovered definition (339 per-ID, 418 batch-level), 125 linked to code or tests by named evidence (94 B264 links kept), 44 unrecovered, 0 certified | `docs/release/b265-component-traceability.csv` |
| ESLint | 0 errors (was 405). 412 warnings, mostly React Compiler readiness rules; the compiler is not enabled. | `docs/release/b265-evidence/eslint-summary.txt` |
| Responsive and Guardian UI | 5 viewports × 5 screens: 25/25 with no overflow and no overlapping controls. The test found a real overlap (Ask Guardian buttons over the tool chips), which was fixed. Full Guardian flow tested in the app. | `docs/release/b265-evidence/ui/` |

## Test commands and results (Dec 3 2026, this workspace)
| Suite | Command | Result |
|---|---|---|
| Backend (all, incl. Guardian, room, security, residence) | `cd backend && python3 -m pytest -q -p no:cacheprovider` | 1082 passed, 15 skipped, 0 failed |
| Frontend unit/contract | `cd frontend && node --experimental-strip-types --test tests/*.mjs` | 501/501 |
| Types | `cd frontend && npx tsc --noEmit -p .` | clean |
| Lint | `cd frontend && npx eslint .` | exit 0 (0 errors) |
| Room regression | `scripts/b265-run-room-regression.sh` (two rooms at a time, SwiftShader) | 10/10 rooms 13/13 |
| Architecture | `node scripts/b265-arch-check.mjs <room>` | 11/11 models pass |
| Responsive + Guardian UI | `node scripts/b265-ui-e2e.mjs` (local stack: real backend, mongomock, real web export) | 25/25; Guardian: plan → 403 hint → allow → validation → run → `independently_confirmed` |
| Component ledger | `python3 scripts/b265-component-recovery.py <Trust 01_Requirement_Reconciliation.csv>` | 63/63 referencing test files pass |

No GPU was available. All rendering was software (SwiftShader). Frame rate, memory and thermal behaviour on iPhone are not measured.

## Codemagic (iPhone and Watch)
Use the existing `staar-home-reconciliation-preflight` workflow (internal TestFlight, uncertified). Do not use Vercel.
1. Push this branch, or apply the bundle (below), and open a PR to `main`.
2. Run `staar-native-compile-116` for an unsigned compile check of the iPhone and Watch targets.
3. Run `staar-home-reconciliation-preflight` for an internal TestFlight build. It stages the winged Guardian and the DIGGITSTAAR master from the private build configuration, as in B263.
4. On a device, check room taps on the painted controls, the Guardian "Approve and run" flow, and walking to the placed models.
Physical certification stays with the owner.

## External blockers (owner action needed)
1. **GitHub write access:** this session's proxy refused the push, and adding the repository was denied. Apply the bundle yourself, or grant the session push access.
2. **Room-shell architecture:** none of the 28 Tripo masters is a room shell. The walls are still the locked pictures projected on a box, so the 11 placed models are set pieces only. Walk-in architecture needs room-shell models (walls, floor and ceiling per room). The owner must supply them or approve their generation.
3. **Owner approval of model choices:** which model goes in which room, and where, was decided by family folder and title only.
4. **Component definitions:** 44 IDs have no definition in any searched source. 636 have a definition but no source names their implementation. These need the original STAAR Hub 757 Component Master Ledger, which was not found in Google Drive, the repository or earlier packages.
5. **Provider-required controls (18):** these need real provider accounts or catalogues: the RSF catalogue, the VIP Exclusive spec, and live booking, commerce and music services.
6. **Physical-device and production certification:** iPhone and Apple Watch on-device verification is still pending.
