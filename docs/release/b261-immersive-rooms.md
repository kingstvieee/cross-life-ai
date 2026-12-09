# B261: rooms open straight into the room, the whole picture in view, the Guardian framed without a button

**Status: PROTOTYPE, review only.** Branch `integration/b261-immersive-rooms`, head `3f52a81a`, built on B260 (`cb1ff9f4`) and GitHub `main` `0a0ca51`
(fetched again for this build: no newer commits). **Not pushed:** this session's GitHub access is still read-only.
Everything below ran in desktop Chrome with software rendering, or on this machine. None of it is an iPhone, Codemagic or TestFlight result.
`physicalIphoneCertified` and `productionApproved` stay false.

## What this build does

1. **The room is the screen.** A picture room opens straight into the room, full screen. There is no information page and no Full screen
   button. A slim bar holds All worlds, the room's name and **Tools**; Tools opens a sheet with the room's tools, unchanged, and its three
   Guardian conversations.
2. **The whole picture, on every screen.** A new lens keeps the whole approved picture in view at its own 60 degrees on any screen shape:
   centred with the room continuing at the sides on a wide screen, at the top with the room continuing below on a phone held upright.
   Nothing is cropped. Beyond the picture the room carries on as a soft copy that settles into a dim, calm floor and ceiling.
3. **Controls off the picture.** In the app the walk pad and Reset view sit in a side margin when there is room, else below the picture.
   The room's action bar moved into Tools, so nothing the scene draws covers a pictured control.
4. **Guardian without a button.** The See Guardian button is gone. He is placed against the picture's own camera, so he stands in the same
   place on every screen. In the six rooms with open floor he stands in the picture. In the four rooms whose picture is panels edge to edge,
   he has a standing zone beside it and the camera turns to him by itself when he lands, moves or speaks, then turns back. A touch always wins.
   He stays 1.9 m tall and is never moved or shrunk to fit.

## Results

| Room | Whole picture in view (portrait · landscape · desktop) | Picture match, phone upright | Scene controls on the picture | Guardian (private QA file) | Walked in Chrome | Room checks |
|---|---|---|---|---|---|---|
| STAAR Hub / Residence | portrait yes · landscape yes · desktop yes | 0.956 | none | in the picture, 1.90 m | 14 m, 12 wall stops | 13/13 |
| STAAR Dreams | portrait yes · landscape yes · desktop yes | 0.943 | none | beside it, framed automatically, 1.90 m | 25 m, 337 wall stops | 13/13 |
| STAAR Health | portrait yes · landscape yes · desktop yes | 0.931 | none | beside it, framed automatically, 1.90 m | 52 m, 180 wall stops | 13/13 |
| STAAR Love Lounge | portrait yes · landscape yes · desktop yes | 0.937 | none | in the picture, 1.90 m | 10 m, 8 wall stops | 13/13 |
| STAAR Singles Realm | portrait yes · landscape yes · desktop yes | 0.946 | none | in the picture, 1.90 m | 10 m, 11 wall stops | 13/13 |
| STAAR Community | portrait yes · landscape yes · desktop yes | 0.937 | none | in the picture, 1.90 m | 10 m, 9 wall stops | 13/13 |
| STAAR Style | portrait yes · landscape yes · desktop yes | 0.938 | none | in the picture, 1.90 m | 18 m, 8 wall stops | 13/13 |
| STARVERSE | portrait yes · landscape yes · desktop yes | 0.945 | none | in the picture, 1.90 m | 11 m, 10 wall stops | 13/13 |
| STAARSONIC | portrait yes · landscape yes · desktop yes | 0.917 | none | beside it, framed automatically, 1.90 m | 23 m, 168 wall stops | 13/13 |
| DIGGITSTAAR | portrait yes · landscape yes · desktop yes | 0.934 | none | beside it, framed automatically, 1.90 m | 26 m, 280 wall stops | 13/13 |

- Picture match on a phone held upright, at 3x pixel density: 0.917 to 0.956.
- Independent room checks: **130/130** (13 per room; B261 adds "framed without a button" and "returns to the picture").
- A Tools conversation reaches the chat: `/chat?portal=style&d…`. Pictured controls on a phone held upright: residence Guardian panel to
  `/chat?portal=home&…`, DIGGITSTAAR Generate Video tile to `/studio-tools?tool=video`.
- Portal Hub to a room: `/environment?world=style`, ready True; after reload True.
- Unchanged where there is no picture room: STAAR Work keeps its page and tools (True); DIGGITSTAAR without its staged master shows the
  entrance (True).

## 3D source assets: what exists

A full search of the owner's Drive found the **STAARWAARDD_TRIPO_ARCHIVE** (created 30 Nov 2026): folders `models`, `portal_families`
(01_HUB, 04_HEALTH, 07_STYLE, 08_STARVERSE, 09_STAARSONIC and others), `original_inputs`, `previews`, and a DIGGITSTAAR Tripo package.
The first page of results alone lists 33 distinct GLB files (28 of 60 to 87 MB, 5 of about 0.24 MB; about 1.8 GB).

They were **not** put into the rooms, for three reasons:

- **Not approved.** The archive's own records mark each model's room assignment as "candidate by title only" and its lineage as "unverified".
  Several were made from text prompts, not the approved pictures. The DIGGITSTAAR brief says unseen surfaces are "proposed reconstructions,
  not approved artwork" and asks for founder confirmation.
- **What they are.** Each is a single Tripo mesh with up to three textures: one object (a console, a district, an island), not a walkable
  room with separate floor, walls and furniture.
- **Size.** 60 to 87 MB each, against the brief's own 5 to 15 MB per room for a phone. Each needs reduction before it can ship.

The repository holds no Blender, Spline, GLB, GLTF or Tripo room files.

## Verification record

| What | Command | Exit | Result |
|---|---|---|---|
| Independent room checks (10 rooms, 13 each) | `node exact_rooms_e2e.mjs; node exact_rooms_roomonly.mjs; python3 -I check_exact_rooms.py RAW CHECK MASTERS` | 0 | 130/130 |
| Guardian regression (hub + 11 rooms, 390 x 844) | `node rooms_e2e_b258.mjs` | 0 | 132/132 |
| Real app, staged build (10 rooms x portrait, landscape, desktop) | `node app_rooms_b261.mjs; python3 -I b261_app_check.py` | 0 | 30/30 whole picture, 0 controls on it, 0 page errors |
| Real app, ordinary build (9 rooms + unchanged pages) | `node app_rooms_b261.mjs` | 0 | 27/27 whole picture; Work and DIGGITSTAAR entrance unchanged |
| Frontend tests | `node --experimental-strip-types --test tests/*.test.mjs` | 0 | 479/479 (B260 baseline 475) |
| TypeScript | `npx tsc --noEmit` | 0 | clean |
| Backend unit tests | `python3 -m pytest -q test_*.py` | 0 | 501/501 |
| Artwork wait script | `node --test scripts/test-wait-for-diggitstaar-internal-artwork.mjs` | 0 | 5/5 |
| IPA artwork verifier | `python3 frontend/scripts/test-diggitstaar-ipa-asset.py` | 0 | 3/3 |
| Component roster checker | `python3 scripts/test-staar-component-receipts.py` | 0 | 14/14 (805 ids frozen) |
| Push to GitHub | `git push` | not attempted again | read-only access (B260: 403 from the session proxy) |

## Not done, with the exact blocker

| Priority | State | Blocker |
|---|---|---|
| 2. Genuine 3D rooms | Not done. Rooms are still the picture on flat layers; away from the opening spot they soften. | The only 3D sources are the unapproved Tripo models above. You choose which (if any) represent each room; then each is reduced and fitted. Modelling ten rooms by hand is art production. |
| 4. Nine room toolsets | Not started. Those rooms have their Guardian conversations and existing tools only. | Scope: each room is its own build (STAAR Work and DIGGITSTAAR each took one). |
| 3. Guardian in the ordinary app | Internal signed lane only. | No Guardian file is release-approved for ordinary builds. |
| 6. Live providers | Not connected. | Your keys and OAuth clients (`OPENAI_API_KEY`, `CONNECT_*`, `PROVIDER_TOKEN_ENCRYPTION_KEY`) and a chosen video, image and voice provider. |
| 8. 805-component reconciliation | Roster frozen (805 ids, 14 checker tests pass); rows not reconciled. | The candidate roster CSV and review ledger the checker needs are not in the repository. |
| 9. Push, pull request, CI | Not done. | Read-only GitHub access. The branch is bundled. |
| 9. Signed IPA, Watch app, TestFlight | Not done. | Codemagic workflows are manual; you start them. |
| iPhone acceptance | Not done. | Physical device. |

## Owner actions

1. Push the bundled branch (commands in the package README), or give this session push access.
2. Look at the Tripo archive and say which model, if any, represents each room.
3. Start Codemagic's signed-archive lane on the pushed commit, then the internal TestFlight lane.
4. Choose the first room for its toolset build.
