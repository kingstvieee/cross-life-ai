# B279: Vision gap audit (3D immersive rooms, lifelike Guardian, tools inside every portal)

Owner direction: "3d immersive rooms nothing flat · the guardian should be life like · everything should feel real · every tool accessible from inside each portal".

| Vision point | State before B279 | B279 | Still open |
|---|---|---|---|
| Tools usable inside each portal | Every tool tap (`router.push`, 28 call sites in `app/environment.tsx`) left the room for a full-screen flat page | **Closed in code.** 13 tool routes now open as glass panels (`transparentModal`) over the live room. The top 20% of the room stays visible and tapping it goes back in. Reduce Transparency gives a solid panel. | Room toolsets for all nine worlds ("Nine room toolsets: Not started", B261) |
| Rooms 3D, nothing flat | Ten rooms plus Work are picture rooms: the approved 2D art on a depth relief (B261/B272/B273). Three Blender interiors exist for iOS review only. | — | **Needs an owner decision on the 3D source.** The only 3D sources are the unapproved Tripo archive (60–87 MB single meshes, room assignment by title only) |
| Guardian lifelike | B277 power flight, rooms walk in; B278 living arms (relaxed hang, pendulum, drift, follow-through) | — | v2 model has no visemes (mouth doesn't speak); face not owner-verified; storyboards need `STAAR_GUARDIAN_V2_KEY` |
| Feels real | Lighting and relief depend on the room source | — | Follows from the 3D room decision |
