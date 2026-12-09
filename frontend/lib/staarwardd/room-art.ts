// B260: the rooms that open as their own approved picture (an "exact room") in the real app.
// B272: STAAR Work opens as its locked picture too. The hub is the portal chamber, so it is not listed.
export const EXACT_ROOM_WORLDS = ['home', 'work', 'creativity', 'wellbeing', 'relationships', 'events', 'style', 'staarverse', 'staarsonic', 'diggitstaar'] as const;
export type ExactRoomWorld = typeof EXACT_ROOM_WORLDS[number];

/** A room has an exact 3D interior when it is listed and, for DIGGITSTAAR, when the approved studio master is staged in this build. */
export function hasExactRoom(world: string, studioStaged: boolean): boolean {
  if (!(EXACT_ROOM_WORLDS as readonly string[]).includes(world)) return false;
  return world !== 'diggitstaar' || studioStaged;
}

/** The scene accepts PNG or JPEG only and verifies the bytes itself; this only labels them correctly. */
export function roomArtDataUrl(base64: string): string | null {
  const body = base64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return null;
  if (body.startsWith('iVBORw0KGgo')) return 'data:image/png;base64,' + body;
  if (body.startsWith('/9j/')) return 'data:image/jpeg;base64,' + body;
  return null;
}
