# B265 placed Tripo architecture: verification

Status: candidates. Not certified. productionApproved=false, physicalIphoneCertified=false.

## Reconciliation of the B264 "seven placed" claim
Both earlier reports were partly right. B264 did place seven textured LOD1 models in code (solid, grounded), so "seven placed" is true. But each was slid out of the opening view, scaled to 2.6–3.0 m regardless of content (the lounge's people stood ~2.5 m tall, miniature dioramas were room-height), and nothing checked them from a walking viewpoint, so "none visibly integrated" was also true.

## What B265 changed
- Real-world scale from renders of each model: lounge 1.9 m (people ~1.7 m), studio desk 1.9 m overall, dioramas (creativity, staarverse, Toronto) 1.3–1.4 m display pieces, wellbeing podium 2.4 m.
- Four more set pieces placed: teddy (relationships, 0.7 m), trophy plinth (events, 1.2 m), fashion storefront (style, 2.8 m), smart-home globe interface (home, 1.6 m). 11 models in 8 rooms.
- Rejected after rendering: second luxury lounge and second music studio (fragmented loose pieces, not one object); cities, districts, worlds and the woman character (not set dressing); four untitled "Tripo Demo Model" files and unassigned interface/sphere/pods (no room evidence). 17 of 28 remain unplaced on purpose.
- QA-only camera hook and `scripts/b265-arch-check.mjs`: per model, grounded, solid in the collision index, textured, lit, out of the opening view, and measured in screenshots from the home spot turned toward it and from a standing viewpoint on the walk to it.

## Results (headless Chrome, SwiftShader software rendering; no GPU was available)
| room | # | size m (w,h,d) | grounded | solid | textured | lit | out of opening view | visible when walking | screen % |
|---|---|---|---|---|---|---|---|---|---|
| creativity | 0 | [2.36, 1.3, 2.04] | True | True | True | True | True | True | 14.5 |
| events | 0 | [2.38, 1.3, 2.26] | True | True | True | True | True | True | 15.9 |
| events | 1 | [2.81, 1.2, 2.81] | True | True | True | True | True | True | 14.8 |
| home | 0 | [1.51, 1.6, 1.5] | True | True | True | True | True | True | 23.8 |
| relationships | 0 | [3.82, 1.9, 3.8] | True | True | True | True | True | True | 14.7 |
| relationships | 1 | [0.97, 0.7, 0.95] | True | True | True | True | True | True | 13.2 |
| staarsonic | 0 | [4.34, 1.9, 4.33] | True | True | True | True | True | True | 13 |
| staarverse | 0 | [3.1, 1.4, 3.07] | True | True | True | True | True | True | 13.2 |
| style | 0 | [6.38, 2.4, 6.1] | True | True | True | True | True | True | 62.6 |
| style | 1 | [5.69, 2.8, 5.02] | True | True | True | True | True | True | 39.7 |
| wellbeing | 0 | [5.4, 2.4, 4.86] | True | True | True | True | True | True | 12.4 |

All 11 pass every check above. Solid triangles in each room's collision index rise by each model's triangle count (see JSON `nav`).

## What is still NOT done (owner decision needed)
- The room shell is still the locked picture projected on a box. Outside the picture the room is a dark, soft band, and the models stand in it. None of the 28 Tripo masters is a room shell, so they cannot replace the projected walls. Completed walk-in architecture needs room-shell models (walls, floor, ceiling per room) that do not exist in the archive.
- Placement positions and model-to-room assignments are by family folder and title only; the owner has not approved any of them.
- Rendering was verified in software (SwiftShader). Device GPU rendering, frame rate and memory on iPhone are not verified.
- relationships-singles and diggitstaar have no visual candidate (diggitstaar keeps its collision-only console mesh).
