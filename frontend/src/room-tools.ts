import { workControls } from '../scene-src/work-controls.js';

export type RoomTool = { label: string; action: string };
export type RoomToolContext = {
  /** The world's three conversation tools, in order (WORLD_BY_ID[world].choices). */
  choices: readonly string[];
  variant: 'realm' | 'singles';
  signedIn: boolean;
  relationshipNotes: boolean;
  web: boolean;
};

/**
 * Every tool a portal offers, so each one can be opened from inside its 3D room
 * as well as from the artwork fallback. Actions are local navigation keys that
 * app/environment.tsx resolves; none of them calls a device or provider directly.
 */
export function roomTools(world: string, ctx: RoomToolContext): RoomTool[] {
  if (world === 'hub') return [];
  if (world === 'work') return workControls.map(control => ({ label: control.label, action: control.action }));
  const tools: RoomTool[] = ctx.choices.slice(0, 3).map((label, index) => ({ label, action: 'conversation:' + index }));
  const add = (label: string, action: string) => tools.push({ label, action });
  if (world === 'home') { add('Daily check-in', 'checkins'); add('Home security', 'home:safety'); }
  if (world === 'wellbeing') { add('Check-ins', 'checkins'); add('Pet care', 'wellbeing:petcare'); }
  if (world === 'events') add('Toronto events', 'events:discovery');
  if (world === 'diggitstaar') add('Campaign editor', 'diggitstaar:campaign');
  if (world === 'relationships' && ctx.variant === 'realm' && ctx.relationshipNotes) add('Relationship notes', 'relationships:notes');
  if (world === 'staarsonic' && ctx.signedIn) add('Track session sheet', 'staarsonic:track-sheet');
  if (world === 'style' && ctx.web) add('Style Swap', 'style:swap');
  add(world === 'home' ? 'Home connections and device setup'
    : world === 'diggitstaar' ? 'Canva account and designs'
    : 'Connection setup', 'connections');
  return tools;
}
