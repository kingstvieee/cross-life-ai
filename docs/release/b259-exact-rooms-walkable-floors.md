# B259: every room is its exact artwork, with a created walkable floor

**Status: PROTOTYPE, review only.** Local branch `feat/b254-winged-guardian-wiring`, not pushed. Not owner-approved, not device-tested, not released.
Everything below ran in desktop Chrome with software rendering. None of it is an iPhone result.

## What changed

Ten rooms now open as their own picture and can be walked: DIGGITSTAAR, the STAAR Hub residence, STAAR Dreams, STAAR Health, STAAR Love (Love Lounge and
Singles realm), STAAR Community, STAAR Style, STARVERSE and STAARSONIC. STAAR Work (B256/B257) and the Portal Hub are unchanged and excluded by code.

- **Exact visuals.** The room's master picture is projected from its own camera onto a 3D shell (floor, walls, ceiling) plus flat layers for what stands in
  the picture. Raw pixels in, raw pixels out: no tone mapping, no fog. The opening view is therefore the picture itself.
- **Created floor.** Each room gets a walkable floor, four solid walls and solid boxes for the main objects (desk, console, pedestal). STARVERSE is a vista:
  an unseen 10 m deck with rails, so the picture stays whole. Walking is first person from the opening spot.
- **Guardian.** Physical scale (1.9 m), feet on the created floor, never in front of a control. Where the whole picture is controls he stands beside it and a
  **See Guardian** button turns the view to him. He never turns the opening view. The visitor stops 1.57 m from him (talking distance).
- **Beyond the picture.** Outside the picture's edges, and on surfaces its camera cannot see, the room shows a soft, dimmed copy of the same picture. This is
  a continuation, not painted art.
- **New masters.** The four pictures the owner sent on 2 Dec 2026 replace `locked/home.png`, `creativity.png`, `style.png` and `staarsonic.png`
  (owner's choice, recorded in `locked/README.md`). Each room accepts only the picture whose SHA-256 is pinned in the scene.

## Results (Chrome, 1600 x 900; walk at 800 x 450)

| Room | Opening view vs master, SSIM | Colour difference | Walked | Stops at a wall or object | Closest to a solid (body 0.35 m) | Guardian stands | Guardian height | Checks |
|---|---|---|---|---|---|---|---|---|
| DIGGITSTAAR · AI Content Studio | 0.997 | 0.27 | 13.6 m, 126 steps | 27 | 0.352 m | beside it, See Guardian | 1.879 m | 12/12 |
| STAAR Dreams | 0.994 | 0.45 | 15.4 m, 454 steps | 55 | 0.352 m | beside it, See Guardian | 1.883 m | 12/12 |
| STAAR Hub · Residence | 0.995 | 0.41 | 14.3 m, 156 steps | 10 | 0.394 m | in the picture | 1.898 m | 12/12 |
| STAAR Health | 0.977 | 0.79 | 35.3 m, 616 steps | 17 | 0.359 m | beside it, See Guardian | 1.882 m | 12/12 |
| STAAR Love · The Love Lounge | 0.994 | 0.40 | 11.0 m, 120 steps | 12 | 0.373 m | in the picture | 1.898 m | 12/12 |
| STAAR Love · Singles realm | 0.995 | 0.44 | 10.9 m, 117 steps | 10 | 0.373 m | in the picture | 1.898 m | 12/12 |
| STAAR Community | 0.994 | 0.47 | 11.0 m, 122 steps | 13 | 0.373 m | in the picture | 1.898 m | 12/12 |
| STAAR Style | 0.994 | 0.45 | 18.4 m, 520 steps | 18 | 0.380 m | in the picture | 1.898 m | 12/12 |
| STARVERSE | 0.994 | 0.43 | 11.0 m, 119 steps | 11 | 0.373 m | in the picture | 1.898 m | 12/12 |
| STAARSONIC | 0.951 | 1.29 | 20.3 m, 279 steps | 106 | 0.360 m | beside it, See Guardian | 1.882 m | 12/12 |

Independent checker (`check_exact_rooms.py`, re-derives every step from the collision surfaces as built, not from the scene's code): **120/120**.
SSIM range 0.951 to 0.997; B258's hand-built DIGGITSTAAR room scored 0.064 on the same measure. Guardian height 1.879 to 1.898 m,
measured in pose at one fixed scale (target 1.9 m).

Suites: Guardian regression, hub + 11 rooms (390 x 844): 132/132; Frontend tests: 458/458; Type-check: clean; Backend unit tests: 500/500 (no backend change).

## Bugs found by running it, and fixed in this build

1. **The Guardian turned the opening view.** In rooms where the picture is all controls, placing him turned the camera, so the room opened on a side wall
   instead of its artwork (SSIM 0.04 to 0.06). He now stands beside the picture and the view is never turned for the visitor.
2. **Hidden surfaces showed a second sharp copy of the picture.** The depth pass that decides what the picture's camera can see was never drawn (its
   materials read the texture being drawn to, and WebGL drops such draws). It is now drawn with a plain material; hidden surfaces get the soft copy.
3. **Walking recorded no movement** from the opening view (the view sits 1 cm behind its target and the heading test rejected it). Fixed.
4. **Walking into the Guardian filled the screen with his face.** First-person rooms now keep a 1.57 m talking distance.
5. **STARVERSE had no standing spot for him** (deck too small, and the vista floor far below was read as the room's floor). Deck is 10 m; the vista is scenery.

## What this build does not do

- **The app does not show these rooms yet.** They run in the private local QA pages. The app's room screen does not yet hand the picture to the 3D scene;
  that wiring is the next step before anyone can see this on a phone.
- **Tools behind the pictures.** Only DIGGITSTAAR's controls open tools (B258). In the other rooms the tiles in the picture are not tappable yet; each room
  keeps its three Guardian conversation choices. Each room's working tools are separate builds, one room at a time, as was done for STAAR Work.
- **It is one painting, not a model.** Within about 3 m of the opening spot the room holds together. Further away, and behind the picture's layers, it
  stretches and softens.
- **Phone held upright.** The opening view equals the picture on a 16:9 landscape screen, which is what was measured. Upright (390 x 844) the room shows
  the middle of the picture, larger, and the visitor drags to look across it. The Guardian regression ran at that size; the picture match did not.
- **The 3D rooms are private QA only.** The signed-in app still shows each room's locked picture as a flat image, as before.
- **DIGGITSTAAR's master.** The approved private studio master (SHA-256 `b5a55b64…`) is not in the repository. This run used the chat copy, accepted on local
  QA pages only and labelled as a copy.
- **Not run:** iPhone, live Google sign-in, `OPENAI_API_KEY` voice. Legacy backend tests under `backend/tests/` need a deployed server and were not run.
- **Owner visual acceptance is pending** for all ten rooms.
