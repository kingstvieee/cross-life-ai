// B260: the register of every interactive control the rooms actually have, generated from the scene's own room
// definitions so it cannot drift from what is tappable. Anything pictured in a room but not listed here is artwork,
// not a control, and must not be described as functional.
//   node scripts/room-control-registry.mjs            prints the register
//   node scripts/room-control-registry.mjs --write    writes docs/release/b260-room-control-registry.json
import {readFile, writeFile} from 'node:fs/promises';

const ROOM_NAMES = {diggitstaar: 'DIGGITSTAAR', home: 'STAAR Hub / Residence', creativity: 'STAAR Dreams', wellbeing: 'STAAR Health', relationships: 'STAAR Love Lounge',
  'relationships-singles': 'STAAR Singles Realm', events: 'STAAR Community', style: 'STAAR Style', staarverse: 'STARVERSE', staarsonic: 'STAARSONIC', work: 'STAAR Work'};
const slug = text => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function roomControlRegistry() {
  const scene = await readFile(new URL('../scene-src/worlds.js', import.meta.url), 'utf8');
  const from = scene.indexOf('  const talk=labels=>'), to = scene.indexOf('  function exactRoom(art,cfg,key){');
  if (from < 0 || to < from) throw new Error('Room definitions not found in the scene source');
  const rooms = new Function(scene.slice(from, to) + ';return EXACT_ROOMS;')();
  const destination = (action, key) => key === 'work' && action === 'tool:calendar' ? '/connections?world=work' : action.startsWith('tool:') ? `/${key === 'home' ? 'residence' : key === 'work' ? 'work' : 'studio'}-tools?tool=${action.slice(5)}` : action.startsWith('conversation:') ? '/chat (room conversation ' + (Number(action.slice(13)) + 1) + ')' : action;
  return {schema: 'staar-room-control-registry-v1', generatedFrom: 'frontend/scene-src/worlds.js EXACT_ROOMS',
    note: 'Only the controls listed are interactive. Other tiles painted in a room picture are artwork until a later build gives them a real capability.',
    rooms: Object.entries(rooms).map(([key, cfg]) => {
      const world = key === 'relationships-singles' ? 'relationships' : key;
      const pictured = cfg.controls.map(([layer, x0, y0, x1, y1, label, action]) => ({id: `${key}.picture.${slug(label)}`, label, action, destination: destination(action, key), layer, rectPx: [x0, y0, x1, y1], gridPx: cfg.grid}));
      const bar = cfg.bar.map(([label, action]) => ({id: `${key}.bar.${slug(label)}`, label, action, destination: destination(action, key)}));
      return {room: key, name: ROOM_NAMES[key], world, variant: key === 'relationships-singles' ? 'singles' : 'realm', picturedControls: pictured, barControls: bar,
        interactiveControlCount: pictured.length + bar.length};
    })};
}

if (process.argv[1]?.endsWith('/room-control-registry.mjs')) {
  const registry = await roomControlRegistry(), text = JSON.stringify(registry, null, 1) + '\n';
  if (process.argv.includes('--write')) { await writeFile(new URL('../../docs/release/b260-room-control-registry.json', import.meta.url), text); console.log('written:', registry.rooms.map(r => `${r.room} ${r.interactiveControlCount}`).join(', ')); }
  else process.stdout.write(text);
}
