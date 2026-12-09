# Room meshes (B262)

Meshes recovered from the owner's STAARWAARDD_TRIPO_ARCHIVE (Google Drive) and fitted to an exact room. They are bundled into the
scene as base64 (`build.mjs` loads `.glb` files with esbuild's base64 loader) and parsed offline: nothing is fetched at run time.

| Room | File | Master in the archive | Master SHA-256 | Derivative SHA-256 | Size |
|---|---|---|---|---|---|
| DIGGITSTAAR | `diggitstaar-console.glb` | `DIGGITSTAAR_03_SMART_MESH_CANDIDATE.glb` (Drive id `1c1IWr46KYcIpVpx2jHXRPwCPN7c5MOai`, created 2026-11-30) | `c7b54baba02707537a02b8b4f2c8ef04567dc84783f9dd53e176b936d5f70371` | `8f47c43eca3c9029bbcfea8dce91229e1da473a353e3b43d7a8a801db5251759` | 141,260 bytes (master 239,948) |

## How the derivative was made

The master is never modified. The derivative is the master with `KHR_materials_volume` removed (three.js would draw it as
transmissive glass), then gltf-transform `dedup`, `weld`, `prune` and `quantize` (positions 14 bit, normals 10 bit, stored with
`KHR_mesh_quantization`, which three.js reads natively). 9,577 triangles; no textures.

## How the room uses it

The archive's downloadable meshes are untextured, low-poly smart meshes (one grey material, no UVs worth projecting onto). Drawn
bare they look worse than the approved picture they would stand in for, so in this build the console is **collision geometry only**:
it is placed at `EXACT_ROOMS.diggitstaar.mesh` (scale 4.2, centred and grounded at `[0, 0, -1.85]`), marked solid for the walker
and the Guardian's placement, and drawn with `colorWrite:false` so the picture stays the picture. It replaced the hand-sized
desk box the room used before.

The textured 4K masters in the archive (60 to 87 MB each) are the visual candidates. The Drive connector used in this build reads
files of 10 MB or less, so those masters were not retrieved; a mobile derivative of one (target 5 to 15 MB per room) needs the
file supplied directly.

The archive marks every assignment as "candidate by title only" and every lineage as "unverified". This mesh was matched to the
DIGGITSTAAR room by its title and its shape (a curved control station that sits where the studio desk is painted); it is not an
owner-approved model.
