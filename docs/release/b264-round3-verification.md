# B264 round 3: regression recount, Tripo placement, 805 mapping

Status: candidates and prototypes. productionApproved=false, physicalIphoneCertified=false. Nothing here is certified.

## 1. Regression recount
- The earlier 11/13 result was a harness error: the checker was given `scene-src/portal-art` pictures instead of the locked room masters in
  `assets/images/staarwardd/locked/`. With the locked masters (`b259/masters_b260.json`) the nine-room e2e scores 13/13 in every room
  (ssim 0.951 to 0.995). Per-room JSON: `b264-evidence/baseline-*.CHECK.json` (two shown) and `visual-*.CHECK.json`.
- Full suites after the change: frontend `node --test tests/*.test.mjs` 495/495; backend pytest 866 passed, 15 skipped. Three backend test
  modules (`test_guardian_durable_admission`, `test_guardian_durable_executor`, `test_guardian_tool_router`) fail at import
  (`No module named 'backend'`) and fail identically with this change stashed: pre-existing, not caused by B264.
- tsc --noEmit clean; eslint clean on the new B264 frontend files.

## 2. Tripo geometry in rooms
Seven room candidates are placed (creativity, wellbeing, relationships, events, style, staarverse, staarsonic). Each is scaled to a set height,
grounded on the floor, tagged solid for collision, and auto-slid out of the approved picture's opening view. With the models built in, the independent
checker still scores 13/13 in all seven rooms. In the opening view they are not visible; they appear as the person walks.
Not done: 21 of 28 masters unplaced; relationships-singles, home and diggitstaar have no candidate; no lighting/material/orientation sign-off;
no visual-architecture certification; assignments remain "candidate by title only".
Derivative checksums:
- creativity.glb: 777548f4fb4a463d2051126473d37d07721015ae2b425c27e994ddf0527c7b9c
- events.glb: 09bf53928fe72f295cb98b4ed149ed82dd3e7c21bed0f07e2cd6fcc6cb024800
- relationships.glb: 49b2474d4c8f9db775f8b19cb81370f1ce5a3f31604d5cd22220dfa7d0451292
- staarsonic.glb: 0f267e1d2670258085586434815e7aa4df3b3f85c6e6d6f61ef5312e882a24eb
- staarverse.glb: 4af149c48971e43bbdc88fa39b19ca4abd266d0b993db548db64b0d9eabd238a
- style.glb: 0176efc030037b6e532984fcdc707d67b911bb8662e93f2edd3c1a24004d5e2d
- wellbeing.glb: 1214b3322a877d7d976e16f2130d5ad7e82d142c27b78de7f71248d7f9c73378

## 3. 805 components
`b264-component-test-mapping.csv/json`: 94 rows exercised by passing tests, 711 without recovered definitions, 0 certified. The 711 need the owner's
original specification files; none were invented.
