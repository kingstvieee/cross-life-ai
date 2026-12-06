# STAARWAARDD — Owner Physical Acceptance Checklist

Scope: B255 Work Command Environment, actual signed internal TestFlight build.
Status: PENDING — complete on a physical iPhone; simulation is not acceptance evidence.

## Build and device details

- TestFlight Build Number: ____________________
- Device Model: ____________________
- iOS Version: ____________________
- Test Date (including timezone): ____________________
- Git Commit SHA / signed IPA SHA-256 (if available): ____________________
- Owner / Tester: ____________________

## Physical acceptance tests

Mark exactly one result per row after executing the test on the installed build. Attach evidence or describe any defect. Leave untested items pending.

| # | Acceptance test | Pass | Fail | Evidence / notes |
|---|---|---|---|---|
| 1 | Guardian automatic entrance, landing, movement and audible greeting. | [ ] | [ ] | |
| 2 | Work environment geometry, materials, lighting and collision boundaries. | [ ] | [ ] | |
| 3 | All 15 interactive controls. | [ ] | [ ] | |
| 4 | Production voice and synchronized facial movement. | [ ] | [ ] | |
| 5 | Google and Microsoft authentication and live calendar retrieval. | [ ] | [ ] | |
| 6 | Navigation between Work and the Hub without crashes or regressions. | [ ] | [ ] | |

## Overall result

- Overall Pass/Fail status: [ ] PASS / [ ] FAIL / [ ] PENDING
- Evidence references (screenshots, recordings, signed build receipt): ____________________
- Defects or exceptions: ____________________
- Owner acceptance statement and signature: ____________________
- Date signed: ____________________

Physical acceptance applies only to the identified build and scope. Production approval is a separate owner decision after the actual release gates and physical acceptance are verified. Do not include credentials, tokens or private calendar content in evidence.

## Canonical registry hold

- productionApproved: false
- physicalIphoneCertified: false

Do not update these flags based on simulation or an incomplete checklist. Return the completed checklist and build-specific evidence for reconciliation.
