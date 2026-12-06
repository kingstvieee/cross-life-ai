# B255: Guardian in all eleven locked rooms, animation finish, ring-tap fix, live voice readiness

Status: private review build. Not owner-approved, not device-tested, not released.

## Guardian asset

`Guardian_B255_Winged_LockedFinish_QA_NOT_RELEASED.glb`, SHA-256 `15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa`.
B255 is B254 with two clip fixes. B254's face, Build 229 finish lock, nape paint and foot contact are unchanged.

- **Guardian_Land:** the pelvis no longer drifts sideways before touchdown. B254 moved it 134 cm; B255 corrects it only while a foot is on the ground (4.7 cm).
- **Walk start and run start:** a 0.12-second wobble in the source clip split the right foot's stance in B254, so the foot snapped 20 cm forward in 25 ms. Peak ankle speed in the walk start drops from 11.5 to 0.6 m/s, and in the run start from 13.2 to 1.6 m/s.

B255 is pinned in the same places as B254: the prefitted loader, the production-importer quarantine, the armour-lock exclusion and Codemagic (`STAAR_B255_REVIEW_DRIVE_ID`, with fallback to B254, then the original pair).

## Runtime animation (`guardian-locomotion.js`)

- **Planted-foot anchor:** after root motion, the foot points still on the ground are held in place. The anchor works in the parent frame, so the hub mount turning with the camera does not affect it, and it is speed-capped.
- **Stride-matched stops:** walk and run stop from the loop time that best matches the stop clip's first pose. A stop requested during a start clip runs on into the loop first.
- **Settle:** after a stop clip, the pose fades back over 0.45 seconds instead of snapping to the rest pose.
- **`stoppingDistance()` and `minimumStoppingDistance()`:** the scene brakes at the last stop entry that still fits. A walk or run that cannot start, stride and stop inside the free space is refused (`not-enough-room`) rather than sliding or clipping.

The world-space slip of planted feet through every gait transition was up to 4–5 m/s and is now at most 0.09 m/s at 60–120 fps. Measurements are in `B255_LOCOMOTION_QA.json`.

## Rooms (`worlds.js`)

The ten portal worlds and the Singles Lounge now mount the same release-gated Guardian as the hub: internal TestFlight review, or local QA only. Guest and read-only scenes never do, and production still requires an approved asset.

- **Spot:** chosen from the room's own geometry. He stands on a tagged stage or the floor, never on a raised island or table, and is clear of objects for his whole height. His body, head and wings must be in sight of the camera; only feet and shins may be behind a desk. He must not cover a labelled control.
- **Entrance:** he flies in and lands automatically, then `guardian-arrived` is reported.
- **Face and voice:** the face reports ready with the real rig hash. The native and web hosts now register the rig hash in every signed-in scene, not only the hub, so speech moves his mouth in the rooms.

## Ring-tap navigation fix

An invisible 3.9-high column over the hub pedestal swallowed taps on the visible part of the card behind the Guardian, and on the empty column when no Guardian is mounted. Picking now tests the ring cards, then the Guardian's real meshes and a pedestal-only volume.

In Chrome, one tap entered each of the ten portals, both with and without a Guardian. Drags, sky taps and stage taps entered nothing.

## Live voice

The live preview server is up and its database is connected, but voice is not configured:

- Guardian narration returns `502 tts_failed`. With no `OPENAI_API_KEY`, the server falls back to the Emergent provider, whose module is not installed. This was reproduced in the built image.
- Atlas and Kaia return `503 companion_voice_not_configured`.
- The image had no ffmpeg or Rhubarb, so server lip-sync could not run.

Fixed in this branch:

- `backend/Dockerfile` installs ffmpeg and Rhubarb 1.13.0, pinned by SHA-256, and sets `GUARDIAN_RHUBARB_BINARY` and `GUARDIAN_FFMPEG_BINARY`. Alignment was verified inside a local build of this image.
- `render.yaml` declares `OPENAI_API_KEY` (entered in Render only) and `GUARDIAN_SPEECH_PROVIDER=openai`.

Owner action: add `OPENAI_API_KEY` to the Render preview service, deploy this branch (auto-deploy is off), then repeat on production.
