import { workControls } from '../scene-src/work-controls.js';
import { interiorTools } from '../scene-src/navigation.js';
const worlds = new Set(['hub', 'home', 'work', 'creativity', 'wellbeing', 'relationships', 'events', 'style', 'staarverse', 'staarsonic', 'diggitstaar']);
/** The selected portal is a local identifier, never a redirect URL or a private action. */
export function portalDestination(value: unknown): string | null {
  return typeof value === 'string' && value !== 'hub' && worlds.has(value) ? value : null;
}

/** Renderer events request local navigation only, never device or provider actions. */
export function sceneAction(value: unknown, world: string): string | null {
  if (!value || typeof value !== 'object') return null;
  const event = value as Record<string, unknown>;
  if (event.source !== 'staar-scene-v1' || event.type !== 'select' || event.world !== world || typeof event.action !== 'string') return null;
  const action = event.action;
  if (world === 'hub') return action.startsWith('world:') && portalDestination(action.slice(6)) ? action : null;
  if (!worlds.has(world)) return null;
  // Work: the painted Work controls (main) or one of the nine named Work tool tiles (B257). Local navigation only.
  if (world === 'work') return workControls.some(c=>c.action===action) || /^tool:(schedule|projects|calendar|finance|documents|workforce|employer|import|setup)$/.test(action) ? action : null;
  const interior = interiorTools(world) as Array<[string,string]> | null;
  if (interior?.some(([, key]) => key === action)) return action;
  if (action === 'connections' || /^conversation:[012]$/.test(action)) return action;
  // STAAR Work tool tiles open the matching in-app tool screen: local navigation only.
  if (world === 'work' && /^tool:(schedule|projects|calendar|finance|documents|workforce|employer|import|setup)$/.test(action)) return action;
  // DIGGITSTAAR studio controls open the matching in-app studio tool screen: local navigation only.
  if (world === 'diggitstaar' && /^tool:(gmail|video|images|scripts|voice|brand|campaign|editor|workflow|leads|integrations|dashboard|projects|workload|calendar|assets|analytics|team|website)$/.test(action)) return action;
  // STAAR Hub / Residence controls painted on the residence artwork open the matching in-app residence tool: local navigation only.
  if (world === 'home' && /^tool:(rooms|devices|security|scenes|status|settings|more)$/.test(action)) return action;
  return world === 'home' && action === 'checkins' ? action : null;
}

/** Host-side fallback when the sandboxed 3D WebView cannot load. No provider/device execution. */
export function sceneFallbackActions(world: string): Array<[string, string]> {
  const ids = ['home', 'work', 'creativity', 'wellbeing', 'relationships', 'events', 'style', 'staarverse', 'staarsonic', 'diggitstaar'];
  const names = ['STAAR Hub', 'STAAR Work', 'STAAR Dreams', 'STAAR Health', 'STAAR Love', 'STAAR Village', 'STAAR Closet', 'STARVERSE', 'STAARSONIC', 'DIGGITSTAAR'];
  if (world === 'hub') return ids.map((id, index) => [names[index], 'world:' + id]);
  if (!ids.includes(world)) return [];
  if (world === 'work') return workControls.map(c=>[c.label,c.action]);
  const interior = interiorTools(world) as Array<[string,string]> | null;
  if (interior) return interior;
  return world === 'home'
    ? [['Open conversation', 'conversation:0'], ['Device & tool setup', 'connections'], ['Daily check-in', 'checkins']]
    : [['Open conversation', 'conversation:0'], ['Device & tool setup', 'connections']];
}
