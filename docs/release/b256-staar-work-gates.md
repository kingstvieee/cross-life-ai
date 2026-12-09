# B256: STAAR Work acceptance gates — what ran, what was fixed, what stays open

Status: private review. STAAR Work stays **open**. Not owner-approved, not device-tested, not released. No advance to the next room.

## What a signed-in person sees today

The signed-in STAAR Work screen (`/environment?world=work`) shows the locked artwork itself plus two tools, **Current Work** and **Connection setup**. The 3D Work room and the room Guardian appear only in internal QA builds (local QA pages, internal iPhone QA). The reconstructed `work-command` world file loads only in the internal iPhone QA build (`EAS_BUILD_PROFILE=preview`, `STAAR_IPHONE_ONLY_QA=1`, `EXPO_PUBLIC_WORLD_COLLISION_QA=1`, `EXPO_PUBLIC_GUARDIAN_DEVICE_QA=1`).

## Gate 1: Guardian runtime in the room

Run in Chrome through the private-world QA path with a world file in the pinned file's schema (Z-up, `staarNavigationCandidate`, `staarCollisionRole`, visible floor 0.45 m above the file's lowest point). The fixture is test geometry, not the reconstruction.

- **Bug fixed:** with a world whose visible floor sits more than 0.3 m above the file's lowest point, B255 mounted no Guardian and reported nothing. The B255 baseline run produced no `guardian-face-ready`. Build 201/214 worlds carried a walk collider up to 43 cm under the visible floor, so the real file very likely hits this.
  - The room floor level is now measured (the most common lowest flat surface on a grid around the view), not assumed to be 0.
  - The Guardian waits for the room's world file to settle (mounted, failed, absent, or a 15 s timeout) before looking for his spot.
  - QA builds report `guardian-unavailable` with a reason.
- **After the fix:**
  - He lands on the world floor (foot to surface −1.1 cm). The face reports ready with the B255 rig hash, 4 of 4 speech packets are accepted with visemes, he is in view, and no controls are covered.
  - His own walk is refused cleanly in this room (needs 4.27 m, has 3.55 m).
- **Preview rooms:** the in-app 3D rooms were rerun after the change: hub plus 11 rooms, 132 of 132 checks. Every spot and walk result is identical to B255.

## Gate 2: walking and collision

- **Pinned file:** the pinned `work-command` file (`faedc9bb…`, Build 237) tags its floors `walkable_candidate`. The runtime refuses that tag as ground by design, so walking reports `no-walkable-floor-or-invalid-geometry`. Shown with the fixture tagged the same way. Accepting the floor (a new file and new SHA) or supplying a verified collision proxy is the owner's decision.
- **With the floor accepted (`walkable`), keyboard walking in Chrome:**
  - Spawn equals `testedFreeStart` through the Z-up mapping, with 0.000 m error.
  - 1,068 capsule samples, minimum clearance to solid triangles 0.3505 m (radius 0.35 m), 0 samples off the floor.
  - Stopped at the console, side and back glass, floor edge and tile stands.
  - Checked independently in Python on the exact triangles, mapped back into the file's coordinates. The runtime's 8 cm step-over is applied.
- **Fixes:**
  - The room Guardian is solid to the walker. Before, the walker passed through him; now it stops 0.738 m from him (reach 0.711 m). Stepping away is always allowed.
  - He is placed for the room's overview view, not the close walking camera, which he used to fill.
  - Walking failures report their reason in QA builds (`navigation-unavailable`).
- **Open:** at 3.65 m he is 2.6 times the walker capsule (1.41 m). In the walking view his head is cropped at the start position. His scale in walkable worlds is the owner's decision.

## Gate 3: live tools

Run with the real Expo web export against the real backend (session auth, Work state, the `/api/connections` PKCE flow, the Fernet vault, read-back verification). A local stand-in for Google and Microsoft enforces their protocol. Result: 23 of 23 checks.

- **Current Work:** open tasks from the authenticated Work state, saving the focus, opting in to show it on the Hub, and the hand-off to Guardian review.
- **Calendar connections (Google and Microsoft):**
  - The consent URL is validated: client, exact redirect, read-only scope, PKCE S256, state.
  - The code exchange uses PKCE, and the calendar is read back before the provider counts as connected. Events come from the next seven days only.
  - Tokens are sealed and never sent to the browser: 11 secrets issued, 0 seen in any browser response.
  - Revocation leads to "reconnect required", and reconnecting works.
  - An expired token is refreshed. Denied consent never connects. Disconnect removes the saved credentials.
- **Other tools:** the external shortcuts open only their own site, with a "not linked" notice, and the checklist saves.
- **Access control:** a second account sees nothing of the first, and signed-out requests are refused.

Fixed:

- **Microsoft calendar times:** Microsoft Graph returns zone-less UTC strings with a separate `timeZone` field, and the server dropped the zone, so Toronto read the times 5 h wrong. The server now returns exact instants (`graph_instant`). The screen shows local time, such as "Thu, Dec 3 · 10:00 AM – 11:00 AM", and all-day events never shift a day.
- **Web CanvasKit:** `public/canvaskit.wasm` and the CDN fallback did not match the installed 0.41.0 loader, so every web page threw a LinkError.

Not verified: the real Google and Microsoft endpoints. They need the owner's provider app registrations on Render and one consent from his own account.

## Gate 4: visual match

- **Shipped screen:** the signed-in Work screen serves bytes identical to `locked/work.png` (SHA-256 `b11c3217…`). Rendered: SSIM 0.975, mean ΔE2000 0.5. For scale, the same picture scores 0.998 and 0.25.
- **3D preview room (QA only):** SSIM 0.069 and ΔE 30.0, in the band of a different room (STAAR Work artwork vs STAAR Home artwork: 0.021 and 39.2). It is a blockout, not a match.
- **Reconstructed world:** not reachable from this session, so the side-by-side has not run. Final visual acceptance is the owner's.

## One command for the real file

`run_work_gates.sh /path/to/work-command.glb` runs gates 1, 2 and 4 on the real file and refuses any other SHA.
