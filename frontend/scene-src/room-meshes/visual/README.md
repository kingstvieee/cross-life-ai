# Textured room visuals (B264)

LOD1 derivatives (1024 px WebP, about 30,000 triangles, KHR_mesh_quantization) of seven of the 28 recovered textured Tripo masters,
drawn in their rooms as real, solid, textured architecture. Masters are in the owner's STAARWAARDD_TRIPO_ARCHIVE and were never modified;
checksums for every master and derivative are in `docs/release/b263-tripo-masters.csv`.

Assignment is by the archive's own family folder (03_DREAMS to creativity, 04_HEALTH to wellbeing, 05_LOVE to relationships, 06_COMMUNITY to events,
07_STYLE to style, 08_STARVERSE to staarverse, 09_STAARSONIC to staarsonic). The archive marks assignments as unverified: these are candidates
chosen by family and title, not owner-approved models. Each is a single object (a lounge, a studio, a store), not a room shell, so it stands
in the room as set dressing with collision; it does not replace the approved picture's walls.

Placement is per room in `EXACT_ROOMS[room].visual` (height in metres, floor position, yaw). The model is scaled to that height, grounded on
the floor and tagged solid for the walker and the Guardian's placement. The scene bundles the GLBs as base64 and parses them offline.

Status: candidates, not certified. They are placed and collidable but no visual-architecture certification exists. At load, each model is slid
outward and toward the viewer until it leaves the approved picture's opening view, so the picture is never covered; in the opening view the
models are therefore not visible and appear only as the person walks. Evidence: `evidence/b264_visual` (7 rooms, independent checker 13/13).
The other 21 masters are not placed. No orientation, material or lighting sign-off by the owner has been given.

## B265 update
Scale is now set per model from its content (see docs/release/b265-architecture-verification.md). Four more set pieces are placed:
relationships-teddy, events-trophy, style-storefront, home-smart-interface (LOD1 derivatives; sha256 in docs/release/b263-tripo-masters.csv).
Placements are arrays per room in `ROOM_VISUAL_PLACEMENT`. 11 of 28 masters placed; 17 rejected or unassigned on purpose. Still not certified.
