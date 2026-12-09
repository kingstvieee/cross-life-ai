# B260: the rooms in the real app, and the DIGGITSTAAR master in the repository

**Status: PROTOTYPE, review only.** Branch `integration/b260-rooms-app-artwork`, head `ffb03cd0`, built on GitHub `main` `0a0ca51`.
**Not pushed:** this session has read-only access to the repository and its request for push access was refused, so there is no pull request and no CI run yet.
Everything below ran in desktop Chrome with software rendering, or on this machine. None of it is an iPhone, Codemagic or TestFlight result.
`physicalIphoneCertified` and `productionApproved` stay false.

## What this build does

1. **Rooms in the real app.** The room screen (`/environment`) now opens the walkable room itself. No development switch, no QA page.
   Held upright, the room sits at the top at the picture's own 16:9 shape, so the opening view is the whole picture; it opens full screen on demand
   and fills the screen when the phone is on its side. The approved picture stays underneath and remains if 3D is unavailable.
2. **DIGGITSTAAR master in the repository.** `approved-assets/diggitstaar-studio.jpeg`, 800,886 bytes, SHA-256 `d40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503`,
   both values calculated from the file. It is byte-identical to the file the owner uploaded in commit `3f6c77e` (`IMG_4381.jpeg`).
3. **Codemagic.** Both signed lanes read that file. No Drive token and no manual runner handoff remain. Kept: `STAAR_PRIVATE_PORTAL_ARTWORK_AUTHORIZED=1`
   (lane and both scripts), size and checksum verification before staging, exact staging, IPA asset verification afterwards, Guardian and Apple signing steps.
4. **The room verifies its own picture.** The scene hashes the bytes it is handed (SHA-256) and opens as a room only for the exact pinned master.
   A declared checksum is no longer trusted; one changed byte is refused.
5. **A register of every real control.** `docs/release/b260-room-control-registry.json`, generated from the scene's own definitions: 50 controls
   in ten rooms, each with a unique id, its destination, and a test that the app routes it. Anything else painted in a picture is artwork, not a control.

## Reconciliation with GitHub

- `main` had moved 14 commits past the local work. The local B255 to B259 commits were merged onto it; one test file conflicted and both sides were kept.
- **PR #195 is merged** (`0230f55`). After it, the owner uploaded the JPEG to the repository root (`3f6c77e`), and the next commit (`0a0ca51`) removed it again
  and switched Codemagic to a manual runner handoff, dropping the authorization flag. So the repository-local artwork correction was **not** in place on `main`. This build puts it in place.
- **Component registry.** The frozen roster in `scripts/check-staar-component-receipts.py` still holds 805 ids and its 14 tests pass. The roster CSV and review ledger that the
  checker needs are not in the repository, so rows could not be reconciled one by one. No new component id was assigned.
- PR #181 and other open pull requests were not touched (this session cannot read or write them through the GitHub API).

## Room-by-room acceptance

| # | Room | In the real app | Opening view vs master (SSIM) | Created floor, walked in Chrome | Guardian (private QA file) | Interactive controls | Modelled 3D architecture | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | STAAR Hub / Residence | Yes | QA page 0.995; app stage 0.980 | 15 m walked, 14 wall stops, 12/12 | in the picture, 1.90 m | 4 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 2 | STAAR Work | Picture and its 9 work tools (B257), unchanged | n/a (own build) | n/a here (B256/B257) | Internal QA lane only | 9 work tools (B257) | No | **Existing build**, unchanged |
| 3 | STAAR Dreams | Yes | QA page 0.994; app stage 0.976 | 17 m walked, 25 wall stops, 12/12 | beside the picture, See Guardian, 1.88 m | 4 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 4 | STAAR Health | Yes | QA page 0.977; app stage 0.991 | 37 m walked, 13 wall stops, 12/12 | beside the picture, See Guardian, 1.88 m | 4 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 5 | STAAR Love Lounge | Yes | QA page 0.994; app stage 0.976 | 11 m walked, 10 wall stops, 12/12 | in the picture, 1.90 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 6 | STAAR Singles Realm | Yes | QA page 0.995; app stage 0.977 | 11 m walked, 10 wall stops, 12/12 | in the picture, 1.90 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 7 | STAAR Community | Yes | QA page 0.994; app stage 0.973 | 11 m walked, 11 wall stops, 12/12 | in the picture, 1.90 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 8 | STAAR Style | Yes | QA page 0.994; app stage 0.976 | 22 m walked, 315 wall stops, 12/12 | in the picture, 1.90 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 9 | STARVERSE | Yes | QA page 0.994; app stage 0.977 | 11 m walked, 12 wall stops, 12/12 | in the picture, 1.90 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 10 | STAARSONIC | Yes | QA page 0.951; app stage 0.997 | 20 m walked, 100 wall stops, 12/12 | beside the picture, See Guardian, 1.88 m | 3 controls, all conversation starts; pictured tiles not built | No: one picture on flat layers | **Prototype** |
| 11 | DIGGITSTAAR | Yes, signed lanes only (studio master staged) | QA page 0.997; app stage 0.948 | 14 m walked, 29 wall stops, 12/12 | beside the picture, See Guardian, 1.88 m | 19 studio tools live (B258) | No: one picture on flat layers | **Prototype** |

- Opening view: QA page 0.951 to 0.997 at 1600 x 900; real app stage 0.948 to 0.997, measured on the 394 x 222 point upright room at 3x pixel density.
- Real app, per room: ready in 2.8 to 3.5 s (software rendering), JS heap 38 to 57 MB, the room made 0 network requests, 0 page errors.
- A pictured control reaches a real screen: residence Guardian panel to `/chat?portal=home&`; DIGGITSTAAR Generate Video tile to `/studio-tools?tool=video`.
- Portal transition: Portal Hub, All worlds, STAAR Closet lands on `/environment?world=style` with the room ready: True.
- Deep link and reload keep the session and the room: True. Landscape fills the screen with a Tools button and a way back: True.
- Ordinary (unstaged) web build: STAAR Work unchanged (True), DIGGITSTAAR shows its entrance and tools, not the studio (True).
- Guests stay on the Portal Hub and inspect portals there, as before; rooms need a signed-in account. That rule was not changed.

## Verification record

| What | Command | Exit | Result |
|---|---|---|---|
| Independent room checks (10 rooms) | `node exact_rooms_e2e.mjs; node exact_rooms_roomonly.mjs; python3 -I check_exact_rooms.py RAW CHECK MASTERS` | 0 | 120/120 |
| Guardian regression (hub + 11 rooms, 390 x 844) | `node rooms_e2e_b258.mjs` | 0 | 132/132 |
| Real app rooms (staged web export + real backend) | `node app_rooms_e2e.mjs; node app_rooms_measure.mjs; node app_hub_to_room.mjs` | 0 | 10/10 rooms open, 0 page errors, hub to room true |
| Frontend tests | `node --experimental-strip-types --test tests/*.test.mjs` | 0 | 475/475 (B259 baseline 458) |
| TypeScript | `npx tsc --noEmit` | 0 | clean |
| Backend unit tests | `python3 -m pytest -q test_*.py` | 0 | 501/501 (B259 baseline 500; main added one) |
| Artwork wait script | `node --test scripts/test-wait-for-diggitstaar-internal-artwork.mjs` | 0 | 5/5 |
| IPA artwork verifier | `python3 frontend/scripts/test-diggitstaar-ipa-asset.py` | 0 | 3/3 |
| Component roster checker | `python3 scripts/test-staar-component-receipts.py` | 0 | 14/14 (805 ids frozen) |
| Staging script, authorized | `STAAR_WINGED_SIGNED_INTERNAL_REVIEW=1 STAAR_PRIVATE_PORTAL_ARTWORK_AUTHORIZED=1 node scripts/stage-diggitstaar-internal-artwork.mjs approved-assets/diggitstaar-studio.jpeg` | 0 | staged copy d40d9bf1 |
| Staging script, flag missing | `STAAR_WINGED_SIGNED_INTERNAL_REVIEW=1 node scripts/stage-diggitstaar-internal-artwork.mjs approved-assets/diggitstaar-studio.jpeg` | 1 | refused, as intended |
| Push to GitHub | `git push -u origin integration/b260-rooms-app-artwork` | 403 from the session proxy | not pushed: read-only access |

## Not done, with the exact blocker

| Mandate section | State | Blocker |
|---|---|---|
| 4. Genuine 3D architecture | **Not done.** Rooms are still one picture on flat layers; they stretch and soften away from the opening spot. | No 3D source for the ten pictures was found: the repository holds no Blender, Spline, GLB, GLTF or Tripo room files, and one Drive search for such files returned none in its first 40 results (not an exhaustive search). The pinned Build 201/214 world files are private and were not available here. Modelling ten rooms to match the pictures is art production, not a code change. |
| 5. Guardian without a See Guardian button | **Not changed.** Four pictures (DIGGITSTAAR, Dreams, Health, STAARSONIC) are filled edge to edge with panels. | A 1.9 m figure standing whole in those views must cover pictured controls. "Always visible", "never covers a control" and "exact opening composition" cannot all hold there. Owner decision needed. |
| 5. Guardian in the ordinary app | Guardian appears on the internal signed lane only. | The ordinary build accepts only a release-approved Guardian file; none is approved. Not something to bypass. |
| 6. Every pictured control functional | DIGGITSTAAR: 20 controls, 19 tools (B258). Other nine rooms: conversation starts only. | Each room's tools are their own build (as STAAR Work and DIGGITSTAAR were). Not started. |
| 7. Real video, image, voice, editing, publishing providers | Not connected. A saved video spec is still not a generated video. | Needs provider accounts and keys from the owner (`OPENAI_API_KEY` and a chosen video, image and voice provider). |
| 9. Live sign-in flows | Not run live. B257/B258 checked Google, Gmail labels and Microsoft Calendar against protocol stand-ins only. | Needs the owner's OAuth clients and secrets on Render (`CONNECT_*`, `PROVIDER_TOKEN_ENCRYPTION_KEY`). Apple, Yahoo and Canva were not exercised. |
| 13. Push, pull request, CI, merge | Not done. | This session's GitHub access is read-only; push access was refused. A bundle of the branch is in the review package. |
| 13/14. Signed IPA, Watch app, TestFlight | Not done. | All Codemagic workflows are manual (`events: []`) and need the owner to start them. No build number, IPA checksum or upload receipt exists. |
| 10. iPhone layout, safe areas, performance on device | Chrome only. | Needs a physical iPhone. |

## Owner-only actions

1. Give this session push access to `kingstvieee/cross-life-ai`, or push the bundled branch, so the pull request and CI can run.
2. Decide the Guardian rule for the four all-panel rooms (see section 5 above).
3. Start the Codemagic signed-archive lane on the pushed commit; then the internal TestFlight lane.
4. Set provider keys and OAuth clients on Render for live connections.
5. Physical iPhone acceptance.
