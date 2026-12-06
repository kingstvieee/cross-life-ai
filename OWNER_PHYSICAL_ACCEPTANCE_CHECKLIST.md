1	# STAARWAARDD — Owner Physical Acceptance Checklist
     2	
     3	Scope: B255 Work Command Environment, actual signed internal TestFlight build.
     4	Status: PENDING — complete on a physical iPhone; simulation is not acceptance evidence.
     5	
     6	## Build and device details
     7	
     8	- TestFlight Build Number: ____________________
     9	- Device Model: ____________________
    10	- iOS Version: ____________________
    11	- Test Date (including timezone): ____________________
    12	- Git Commit SHA / signed IPA SHA-256 (if available): ____________________
    13	- Owner / Tester: ____________________
    14	
    15	## Physical acceptance tests
    16	
    17	Mark exactly one result per row after executing the test on the installed build. Attach evidence or describe any defect. Leave untested items pending.
    18	
    19	| # | Acceptance test | Pass | Fail | Evidence / notes |
    20	|---|---|---|---|---|
    21	| 1 | Guardian automatic entrance, landing, movement and audible greeting. | [ ] | [ ] | |
    22	| 2 | Work environment geometry, materials, lighting and collision boundaries. | [ ] | [ ] | |
    23	| 3 | All 15 interactive controls. | [ ] | [ ] | |
    24	| 4 | Production voice and synchronized facial movement. | [ ] | [ ] | |
    25	| 5 | Google and Microsoft authentication and live calendar retrieval. | [ ] | [ ] | |
    26	| 6 | Navigation between Work and the Hub without crashes or regressions. | [ ] | [ ] | |
    27	
    28	## Overall result
    29	
    30	- Overall Pass/Fail status: [ ] PASS / [ ] FAIL / [ ] PENDING
    31	- Evidence references (screenshots, recordings, signed build receipt): ____________________
    32	- Defects or exceptions: ____________________
    33	- Owner acceptance statement and signature: ____________________
    34	- Date signed: ____________________
    35	
    36	Physical acceptance applies only to the identified build and scope. Production approval is a separate owner decision after the actual release gates and physical acceptance are verified. Do not include credentials, tokens or private calendar content in evidence.
    37	
    38	## Canonical registry hold
    39	
    40	- productionApproved: false
    41	- physicalIphoneCertified: false
    42	
    43	Do not update these flags based on simulation or an incomplete checklist. Return the completed checklist and build-specific evidence for reconciliation.