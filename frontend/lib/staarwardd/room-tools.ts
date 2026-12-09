import { B265_TOOLS } from './room-tools-b265.ts';
/** B264 specialised room tools (backend/room_specialists.py). Each tool has typed inputs and returns a computed outcome. */
export type Field = { key: string; label: string; kind: 'text' | 'number' | 'choice' | 'datetime' | 'lines' | 'tags' | 'flag' | 'map' | 'bits'; options?: string[]; hint?: string; cols?: string[] };
export type RoomTool = { id: string; name: string; detail: string; fields: Field[]; build?: (v: Record<string, string>) => Record<string, unknown>; typed?: boolean };

const lines = (v: string = '') => v.split('\n').map(l => l.trim()).filter(Boolean);
const n = (v: string = '') => (v.trim() === '' ? NaN : Number(v));
const when = (v: string) => (v ? new Date(v).toISOString() : '');

const dateIdeas: RoomTool = { id: 'date_ideas', name: 'Date Ideas', detail: 'Ideas that fit your budget (CAD) and energy', fields: [{ key: 'budget_cad', label: 'Budget (CAD)', kind: 'number' }, { key: 'energy', label: 'Energy 1-5', kind: 'number' }], build: v => ({ budget_cad: n(v.budget_cad), energy: n(v.energy) }) };
const draft: RoomTool = { id: 'thoughtful_draft', name: 'Thoughtful Drafts', detail: 'A draft message; nothing is sent', fields: [{ key: 'kind', label: 'Kind', kind: 'choice', options: ['thanks', 'check_in', 'boundary'] }, { key: 'to', label: 'To', kind: 'text' }, { key: 'detail', label: 'About', kind: 'text' }] };

export const ROOM_TOOLKITS: Record<string, { name: string; tools: RoomTool[] }> = {
  work: { name: 'STAAR Work: Guardian planning tools', tools: [] },
  diggitstaar: { name: 'DIGGITSTAAR: Guardian planning tools', tools: [] },
  wellbeing: { name: 'Quiet Water Sanctuary', tools: [
    { id: 'breathe', name: 'Breathe', detail: 'A timed breathing session', fields: [{ key: 'pattern', label: 'Pattern', kind: 'choice', options: ['calm', 'box', '478'] }, { key: 'minutes', label: 'Minutes', kind: 'number' }], build: v => ({ pattern: v.pattern || 'calm', minutes: n(v.minutes) }) },
    { id: 'check_in', name: 'Check In', detail: 'Mood and energy with your own recent trend', fields: [{ key: 'mood', label: 'Mood 1-5', kind: 'number' }, { key: 'energy', label: 'Energy 1-5', kind: 'number' }], build: v => ({ mood: n(v.mood), energy: n(v.energy) }) },
    { id: 'low_energy', name: 'Low-Energy Mode', detail: 'Trim a task list to what fits today', fields: [{ key: 'spoons', label: 'Effort you have (1-12)', kind: 'number' }, { key: 'tasks', label: 'Tasks, one per line: name | effort 1-5 | must', kind: 'lines' }],
      build: v => ({ spoons: n(v.spoons), tasks: lines(v.tasks).map(l => { const [name, effort, must] = l.split('|').map(s => s.trim()); return { name, effort: Number(effort), must: must === 'must' }; }) }) },
  ] },
  style: { name: 'Private Future Atelier', tools: [
    { id: 'closet_add', name: 'Your Closet', detail: 'Add a piece you own', fields: [{ key: 'name', label: 'Name', kind: 'text' }, { key: 'category', label: 'Category', kind: 'choice', options: ['top', 'bottom', 'dress', 'outer', 'shoes', 'accessory'] }, { key: 'formality', label: 'Formality 1-5', kind: 'number' }, { key: 'warmth', label: 'Warmth 1-5', kind: 'number' }], build: v => ({ name: v.name, category: v.category, formality: n(v.formality), warmth: n(v.warmth) }) },
    { id: 'todays_look', name: 'Today’s Look', detail: 'An outfit from your closet for the weather', fields: [{ key: 'formality', label: 'Formality 1-5', kind: 'number' }, { key: 'temp_c', label: 'Temperature °C', kind: 'number' }], build: v => ({ formality: n(v.formality), temp_c: n(v.temp_c) }) },
    { id: 'wardrobe_gaps', name: 'Wardrobe Gaps', detail: 'What your closet is missing', fields: [] },
    { id: 'packing', name: 'Packing', detail: 'What to pack from your closet', fields: [{ key: 'days', label: 'Days', kind: 'number' }, { key: 'temp_c', label: 'Temperature °C', kind: 'number' }], build: v => ({ days: n(v.days), temp_c: n(v.temp_c) }) },
  ] },
  events: { name: 'Current City Gateway', tools: [
    { id: 'plan_around', name: 'Plan Around This', detail: 'Block travel time and catch clashes', fields: [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'start', label: 'Starts', kind: 'datetime' }, { key: 'minutes', label: 'Length (minutes)', kind: 'number' }, { key: 'travel_minutes', label: 'Travel (minutes)', kind: 'number' }], build: v => ({ title: v.title, start: when(v.start), minutes: n(v.minutes), travel_minutes: v.travel_minutes ? n(v.travel_minutes) : 0 }) },
    { id: 'remind_me', name: 'Remind Me', detail: 'A reminder time you set', fields: [{ key: 'text', label: 'Reminder', kind: 'text' }, { key: 'at', label: 'When', kind: 'datetime' }], build: v => ({ text: v.text, at: when(v.at) }) },
    { id: 'invite_draft', name: 'Invite Draft', detail: 'A draft invitation; nothing is sent', fields: [{ key: 'to', label: 'To', kind: 'text' }, { key: 'title', label: 'What', kind: 'text' }, { key: 'start', label: 'When', kind: 'datetime' }, { key: 'place', label: 'Where', kind: 'text' }], build: v => ({ to: v.to, title: v.title, start: when(v.start), place: v.place }) },
  ] },
  relationships: { name: 'Constellation of Connection', tools: [
    { id: 'quality_time', name: 'Quality Time', detail: 'Who is overdue for contact', fields: [{ key: 'people', label: 'One per line: name | last contact YYYY-MM-DD | every N days', kind: 'lines' }],
      build: v => ({ people: lines(v.people).map(l => { const [name, last, every] = l.split('|').map(s => s.trim()); return { name, last_contact: last, every_days: Number(every) }; }) }) },
    dateIdeas, draft,
  ] },
  singles: { name: 'Singles Realm', tools: [
    { id: 'safety_check', name: 'Safety Checks', detail: 'Record a date safety plan (does not notify anyone)', fields: [{ key: 'contact_name', label: 'Trusted contact', kind: 'text' }, { key: 'place', label: 'Place', kind: 'text' }, { key: 'check_in_by', label: 'Check in by', kind: 'datetime' }], build: v => ({ contact_name: v.contact_name, place: v.place, check_in_by: when(v.check_in_by) }) },
    dateIdeas, draft,
  ] },
  creativity: { name: 'Imagination Laboratory', tools: [
    { id: 'idea_forge', name: 'Idea Forge', detail: 'Turn a fragment into a make-it brief', fields: [{ key: 'fragment', label: 'Fragment', kind: 'text' }, { key: 'round', label: 'Round (change for a new take)', kind: 'number' }], build: v => ({ fragment: v.fragment, round: v.round ? n(v.round) : 0 }) },
  ] },
  staarverse: { name: 'STARVERSE', tools: [
    { id: 'episode_plan', name: 'Episodes', detail: 'Beat timings for an episode', fields: [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'minutes', label: 'Minutes', kind: 'number' }], build: v => ({ title: v.title, minutes: n(v.minutes) }) },
    { id: 'character_sheet', name: 'Characters', detail: 'A character sheet', fields: [{ key: 'name', label: 'Name', kind: 'text' }, { key: 'role', label: 'Role', kind: 'text' }, { key: 'want', label: 'Wants to…', kind: 'text' }], build: v => ({ name: v.name, role: v.role, want: v.want }) },
  ] },
  staarsonic: { name: 'STAARSONIC', tools: [
    { id: 'song_structure', name: 'Songs', detail: 'Section timings from a tempo', fields: [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'bpm', label: 'BPM', kind: 'number' }], build: v => ({ title: v.title, bpm: n(v.bpm) }) },
    { id: 'release_plan', name: 'Release Plans', detail: 'A dated checklist back from release day', fields: [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'release_date', label: 'Release date YYYY-MM-DD', kind: 'text' }], build: v => ({ title: v.title, release_date: v.release_date }) },
  ] },
};
for (const [w, tools] of Object.entries(B265_TOOLS)) { const kit = ROOM_TOOLKITS[w]; if (kit) kit.tools.push(...tools.filter(t => !kit.tools.some(x => x.id === t.id))); }
export const roomToolkit = (world: unknown) => (typeof world === 'string' ? ROOM_TOOLKITS[world] ?? null : null);

const typedValue = (f: Field, raw: string): unknown => {
  const val = raw.trim();
  switch (f.kind) {
    case 'flag': return val === 'yes';
    case 'number': return val === '' ? undefined : Number(val);
    case 'datetime': return val === '' ? undefined : new Date(val).toISOString();
    case 'tags': return val === '' ? undefined : val.split(',').map(x => x.trim()).filter(Boolean);
    case 'lines': {
      const rows = lines(raw); if (!rows.length) return undefined; const cols = f.cols ?? [];
      return rows.map(r => { const parts = r.split('|').map(x => x.trim()); const o: Record<string, unknown> = {};
        cols.forEach((c, i) => { const num = c.endsWith('#'); const k = num ? c.slice(0, -1) : c; if (parts[i] !== undefined && parts[i] !== '') o[k] = num ? Number(parts[i]) : parts[i]; }); return o; });
    }
    case 'map': { const rows = lines(raw); return rows.length ? Object.fromEntries(rows.map(r => { const [k, ...rest] = r.split('|'); return [k.trim(), rest.join('|').trim()]; })) : undefined; }
    case 'bits': { const rows = lines(raw); return rows.length ? Object.fromEntries(rows.map(r => { const [k, bits = ''] = r.split('|'); return [k.trim(), bits.trim().split('').filter(c => c === '0' || c === '1').map(Number)]; })) : undefined; }
    case 'choice': return val === '' ? undefined : (f.options ?? []).every(o => o !== '' && !Number.isNaN(Number(o))) ? Number(val) : val;
    default: return val === '' ? undefined : val;
  }
};
export const toolBody = (tool: RoomTool, v: Record<string, string>) => {
  if (tool.build) return tool.build(v);
  if (tool.typed) return Object.fromEntries(tool.fields.map(f => [f.key, typedValue(f, v[f.key] ?? '')]).filter(([, x]) => x !== undefined));
  return Object.fromEntries(tool.fields.map(f => [f.key, v[f.key] ?? '']));
};
