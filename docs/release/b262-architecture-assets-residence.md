# B262: room architecture, recovered 3D assets, and the Residence toolset

Branch `integration/b262-architecture-assets`, built on B261 (`7a34821`). Not pushed: this environment's GitHub access is read only. The work is delivered as a git bundle.

Status words used here: **built** means in this branch and tested; **verified** means checked by an automated test or a recorded browser run; **pending** means it needs something this environment does not have (a device, a provider, the owner's decision or a file).

## What changed

| Area | Status | What it is |
|---|---|---|
| Room surfaces beyond the picture | Built, verified | Outside the picture's frame, walls, ceiling and floor are the room's own surfaces, toned from the picture's nearest edge. The artwork is never stretched, mirrored or blurred to fill the screen. |
| Polished floor | Built, verified | Every walkable floor has a planar reflection: the room rendered from the eye mirrored in the floor, into a target half the screen's resolution, Fresnel weighted and softened. Nothing samples the texture it is drawn into. |
| Portrait foreground | Built, verified | In portrait the space under the picture is that reflective floor, not a blurred copy of the art. |
| Recovered Tripo console (DIGGITSTAAR) | Built, verified | `frontend/scene-src/room-meshes/diggitstaar-console.glb`, a 141 KB quantized derivative of the archive's smart mesh (master unchanged). It is solid for walking and for where the Guardian stands. It is not drawn: the archive's small meshes have no textures, and drawn bare they looked worse than the picture. See `room-meshes/README.md`. |
| Tripo archive inventory | Done | `docs/release/b262-tripo-inventory.csv`: 42 unique models (76 files; most are stored twice). 14 small models retrieved and SHA-256 checked. 28 textured masters (1.84 GB, 17 to 87 MB each) not retrieved: the Drive connector reads files up to 10 MB. |
| Residence toolset (first of nine) | Built, verified | Every control painted on the residence picture now opens a working tool. Details below. |
| 805-component traceability | Ledger built | `docs/release/b262-component-traceability.csv`. Details below. |

## Residence toolset

The painted controls and where they go:

| Painted on the picture | Opens |
|---|---|
| My Residence, Explore Rooms | My Residence: the home's rooms, floor by floor |
| Smart Controls, Control Devices | Smart Controls: lights, climate, locks, cameras, speakers, TVs, plugs and blinds, by room |
| Security, Security Center | Security: disarmed, home or away, locks and cameras, activity log |
| Automations, Daily Scenes | Automations: named scenes that set several devices and the security mode at once |
| Your Residence (status panel) | Your Residence: lighting, climate, security and entertainment, with alerts |
| Settings | Settings: home name and quiet hours |
| More… | Every residence tool, device setup and the daily check-in |
| Guardian panel | The room's Guardian conversation (unchanged) |

The five dock buttons are painted on the floor, so their tap areas lie on the floor plane. They line up with the painting from every viewpoint, not only from the opening view.

Backend: `backend/residence_modules.py`, mounted at `/api/residence`. It covers rooms, devices, security and scenes, plus the status panel and settings.

- Every record belongs to the signed-in account, and other accounts get 404.
- Writes are rate limited. Responses are marked no-store.
- Device settings are checked by device type and allowed range.

**What it is not, yet:** no device platform is connected. A device's settings are the account's record of how it should be. Every response says `connection: "not_connected"` and `applied_to_device: false`, and the screens say so in plain words. Nothing here unlocks a door, arms an alarm or calls anyone, and the security log records `emergency_services_contacted: false`. A scene keeps a time and days, but this build runs a scene only when the person chooses Run.

## 805-component traceability

- **Roster:** the 805 IDs are frozen in `scripts/check-staar-component-receipts.py`. The same set is `02_Canonical_Roster.csv` in the owner's 30 November "Guardian Trust Engineering Evidence" archive on Drive; the two were compared and match exactly.
- **Ledger:** one row per ID, built only from what this repository records. Each row lists the documents that define or describe the ID, the implementation files and tests those documents name (only ones that exist), and every other file that mentions it.

Result:

| Status | IDs |
|---|---|
| Documented with repository evidence | 101 |
| Documented, no file named | 585 |
| Reserved: original definition not recovered | 71 |
| Mentioned only, no definition in the repository | 18 |
| No repository record | 30 |
| Certified | 0 |

The owner's original per-ID definitions (names, purposes, dependencies and entry points for every ID) are not in the repository or in the Drive files searched. The Drive roster has IDs and a checkpoint status only. No feature is assigned to an ID by inference.

## Verification

| Check | Result |
|---|---|
| Independent room checker, 10 picture rooms × 13 checks (final build) | 130/130 |
| Guardian regression, 12 worlds × 11 checks | 132/132 |
| Residence painted controls tapped after the Guardian lands: desktop, portrait, landscape | 36/36 |
| Residence tools end to end in the real app on the real backend (rooms, devices, security, scenes, status, settings, persistence after reload, a signed-out visitor kept out) | 18/18 |
| Rooms in the real app, ordinary build: 9 rooms × 3 screen shapes, whole picture in view, no control on it | 27/27 |
| Rooms in the real app, staged build including DIGGITSTAAR: 10 rooms × 3 shapes | 30/30 |
| Multi-view captures (opening plus two walked views, 3 screen shapes) for Residence, DIGGITSTAAR, Dreams, STAARSONIC | 36 captures, 0 page errors |
| Frontend tests | 485/485 |
| Backend tests | 507/507 |
| Component roster checker / traceability ledger tests | 14/14, 4/4 |
| TypeScript | clean |
| ESLint on the new and changed screens | clean |

The console mesh is 141 KB (about 188 KB as base64 inside the offline scene; the scene runtime is 2,514 KiB). The 5 to 15 MB per room target applies to textured derivatives, which need the masters.

## Open, with the reason

- **Textured room architecture.** The visual Tripo candidates are the 28 textured masters, which this connector cannot download. Owner action: put the chosen GLBs in this session directly, or export them from Tripo under 10 MB. A mobile derivative (KTX2 textures, mesh compression, two levels of detail) needs the file.
- **Walked views.** Two artefacts remain after walking, both visible in the view sheets. Surfaces seen almost edge-on from the opening view (for example DIGGITSTAAR's side walls) show the artwork stretched along them. Gaps uncovered behind standing panels (Dreams, STAARSONIC) are filled with a soft blur of their surroundings. Textured geometry for those surfaces is the fix.
- **The other eight toolsets** (Dreams, Health, Love Lounge, Singles Realm, Community, Style, STARVERSE, STAARSONIC) are not built in this branch. The Residence pattern is ready to repeat: a backend module, a tool screen, painted controls wired to it, and tests.
- **DIGGITSTAAR artwork on main.** Main's newest commit (`0a0ca51`, by the owner, 2 December) removes the public studio artwork and makes Codemagic wait for a private copy on the runner. This branch, following the B260 instruction, keeps the approved JPEG at `approved-assets/diggitstaar-studio.jpeg`, with the size and SHA-256 checks and the authorization flag. Merging would reverse the owner's commit. The owner decides which one stands.
- **Push, pull request, CI, Codemagic, TestFlight.** Pending: GitHub access here is read only. PR #181 is untouched. No signed build was produced.
- **Providers and devices.** No device platform, alarm, lock or camera service is connected. No live provider receipts exist.
- **Physical iPhone acceptance and production approval.** Pending. `physicalIphoneCertified` and `productionApproved` stay false.
