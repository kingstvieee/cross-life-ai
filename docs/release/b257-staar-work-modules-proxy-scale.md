# B257: STAAR Work modules, the walk proxy, a human-scale Guardian in walkable rooms, and the rebuilt Work room

Status: private review. STAAR Work stays **open**. Not owner-approved, not device-tested, not released. No advance to Room 02.

B257 follows the three engineering decisions recommended after B256, and turns the tools pictured in the locked artwork into working modules.

## 1. Guardian scale

- **Walkable rooms:** in a room you can walk in (a mounted world with walking on), the Guardian stands 1.9 m in the file's own metres. The walker capsule is 1.7 m.
- **Everywhere else:** the hub entrance and the camera-only rooms keep the heroic 3.65 m.
- **What scales with him:** his body radius for collision, the visibility sample heights and his walk speed.
- **His own walk:** it now ends 30 cm before the walker's capsule. Before, his walk did not account for the walker at all.

## 2. Floor: an independently validated walk proxy, not promoted floor meshes

The pinned world file is never edited. A separate `<key>.walk-proxy.glb` may accompany it. It must meet four conditions:

- It carries only `solid` and `walkable` roles.
- It names the pinned world by its SHA-256 (`staar-private-walk-proxy-v1`).
- It passes `validate_walk_proxy.py`, which checks four things:
  - **Floor agreement:** where the proxy says floor, the world has its visible floor, within 2 cm.
  - **Solid coverage:** every world solid in the body band is covered by proxy solids, sampled every 5 cm.
  - **Spawn:** the spawn point is clear and on the floor.
  - **Authored route:** the route is clear and on the floor.
- Its exact bytes are pinned in `TEN_WORLD_WALK_PROXY_SHA`. That pin list is empty today. A proxy that is present but not pinned fails the build.

On the fixture with the pinned-file schema:

- **Validated proxy:** the validator passes (floor: 6,912 samples, 0.0 cm difference; solids: 18,869 edge samples, 0 uncovered; spawn and route: 517 samples, all clear).
- **Two broken proxies** are refused:
  - one with the console missing (9,804 uncovered samples);
  - one with the floor raised 5 cm.
- **Chrome run with the proxy:** walking is enabled with the world file untouched. 1,061 capsule samples, minimum clearance 0.367 m against a 0.35 m radius, 0 off the floor, checked against the world's own visible floor and solids. The 1.9 m Guardian (1.58 renderer m in this world) lands on the floor (foot −0.5 cm), speaks with 4 of 4 packets accepted, and covers no controls. The walker never came closer to him than 0.520 m (reach 0.472 m). His own walk is refused cleanly in this room: it needs 1.85 m and has 1.80 m.
- **Without the proxy:** walking stays off (`no-walkable-floor-or-invalid-geometry`).

## 3. The STAAR Work tools from the artwork are working modules

Backend `work_modules.py`. Every route requires a signed-in account and is refused when the account's STAAR Work access is switched off.

| Tool | What it does |
|---|---|
| Schedule & Shifts | Shifts by week, total hours, overnight shifts, overlap flags, duplicate refusal |
| Projects & Tasks | Add, complete, reopen and remove tasks (urgent to low, needs-you); feeds Current Work and the Guardian's evening coordination |
| Calendar & Meetings | The existing Google / Microsoft read-only calendar connection |
| Financial Command (CAD) | Income and expenses in integer cents, month totals, net, expenses by category; no bank connected |
| Documents & Files | Private uploads (PDF, images, text, CSV, ICS, DOCX, XLSX; 5 MB each, 50 MB, 100 files); content must match the type; always downloaded, never rendered |
| AI Workforce | Five agent briefings (Priority Officer, Shift Planner, Finance Analyst, Records Clerk, HR Liaison) computed from the account's own Work data, not AI-written; any briefing can be handed to the Guardian chat |
| Employer / HR · Set Up Manually | Employer, role, type, start date, pay period, HR contact and an https-only HR portal link; the HR system itself is shown as not connected |
| Import Work Info | `.ics` or `.csv` schedule files: a preview first (time zones converted, all-day, unreadable and repeating events counted), then only new shifts are added |

The signed-in STAAR Work screen lists all nine tools under **Work tools** and **Connect My Workplace**. The artwork's four area cards map to tools: My Employment → Employer / HR; My Businesses → Financial Command (CAD); My Career → Documents & Files; My Teams → Projects & Tasks.

## 4. The rebuilt 3D Work room (in-app, QA scenes)

The room follows the artwork's composition:

- **Architecture and view:** chrome ceiling rings with the gold star, holographic globe over an Earth console with screens and a holographic city, a glass wall onto the lake with the skyline and the CN Tower, and a marble floor with gold inlay.
- **Furnishings:** plants, the sofa, the hologram bust and the map panel. There is no executive chair.
- **Controls:** the four cards, six tool tiles and five Connect My Workplace tiles all carry the artwork's names, and every one opens its tool.
- **Phone layout:** two columns of five controls flank the globe, and the Connect My Workplace five are in the control bar.

Preview rooms after these changes (hub plus 11 rooms, phone layout): 132 of 132 checks once DIGGITSTAAR was fixed.

Fixes made along the way:

- A control now counts as covered by the Guardian when any part of it is behind his wings or body. Before, only its centre counted.
- The sky, lake and far shore are never treated as standing surfaces.
- **DIGGITSTAAR:** with wings now counted, the stricter test found his wings hiding "Campaign studio" in DIGGITSTAAR. B255 had passed it with only "udio" showing. The panel now sits above his head line.

Measured against the locked artwork, B257 scores SSIM 0.050 and mean ΔE2000 28.8 (B256: 0.069 / 30.0). Colour overlap rose from 0.22 to 0.40. Pixel similarity stays in the "different picture" band. A procedural room cannot reproduce a painting's exact pixels; the reconstructed world file is what has to match it, and final visual acceptance is the owner's.

## Fixes found by running it

- **Multipart uploads:** they were labelled JSON by the shared API helper. FormData now sets its own boundary.
- **Startup film:** it covers every fresh page load until it ends or is skipped. Tests now skip it the way a person would.

## Still open

- **Real world file:** the reconstructed `work-command.glb` and any real walk proxy are not reachable from this session.
  - The Box workspace that may hold them is hibernated, and its wallet is empty (−20 credits).
  - The Drive recovery archive is over the 10 MB connector limit.
- **Real Google and Microsoft calendar consent:** needs provider registration on Render.
- **Live voice:** needs `OPENAI_API_KEY` on Render.
- **iPhone:** no run on a physical iPhone.
- **Visual acceptance:** final sign-off is the owner's.
