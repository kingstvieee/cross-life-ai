# Approved design masters

Recovered directly from the user's **Design Portal Interiors** conversation on 2026-11-14. Preserve these masters; do not regenerate or silently substitute their appearance.

- homepage.png — signed-in Portal Hub, black/chrome/silver starfield and central platform
- home.png — approved residence concept board, without a stationary human Guardian
- work.png — latest bright Toronto daytime command centre
- creativity.png — expanded Dreams world, music tools removed
- wellbeing.png — latest Yonge–Dundas / Eaton Centre health district
- love.png — approved Relationship Realm, environment ahead of people
- love-singles.png — approved masculine Singles & In the Streets Realm
- events.png — approved Scotiabank Arena / GTA highway map
- style.png — final character-free white-fur RSF couture environment
- staarverse.png — approved gaming world and seven destinations
- staarsonic.png — latest studio with Suno and professional tool directory

These are approved visual references, not 3D meshes or speaking character rigs. A flat scene, moving photograph or looping hover clip must not be represented as the approved real-time 3D implementation.

Official displayed names/order: STAAR Hub, STAAR Work, STAAR Dreams, STAAR Health, STAAR Love, STAAR Village, STAAR Closet, STARVERSE, STAARSONIC. Some master images contain the assistant's inconsistent Community/Style labels; implement the user's explicit naming register in accessible live controls.

## 2026-12-02 owner update (B259)

The owner sent new pictures for four rooms and confirmed, in the session, that they replace the masters above:

- home.png — STAAR Hub residence ("Live · Control · Belong"), 1672 x 941. Replaces the residence concept board.
- creativity.png — STAAR Dreams creative universe with The Creation Chamber.
- style.png — STAAR Style, The Star Closet.
- staarsonic.png — STAARSONIC, The Music Universe.

The scene pins every room master by SHA-256 (`ROOM_ART_SHA` in `scene-src/worlds.js`). Replacing a master here without
updating that pin makes the room fall back to its preview build instead of showing an unapproved picture.

