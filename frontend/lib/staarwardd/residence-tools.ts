/** STAAR Hub / Residence tools (B262). Names are exactly the ones painted on the locked residence artwork. */
export type ResidenceToolId = 'rooms' | 'devices' | 'security' | 'scenes' | 'status' | 'settings' | 'more';

export const RESIDENCE_TOOLS: readonly { id: ResidenceToolId; name: string; painted: string[]; detail: string }[] = [
  { id: 'rooms', name: 'My Residence', painted: ['My Residence', 'Explore Rooms'], detail: 'The rooms of your home, floor by floor, and what is in each one' },
  { id: 'devices', name: 'Smart Controls', painted: ['Smart Controls', 'Control Devices'], detail: 'Lights, climate, locks, cameras, media and blinds, room by room' },
  { id: 'security', name: 'Security', painted: ['Security', 'Security Center'], detail: 'Disarmed, home or away, your locks and cameras, and the activity log' },
  { id: 'scenes', name: 'Automations', painted: ['Automations', 'Daily Scenes'], detail: 'Named scenes that set several devices at once, with the time you keep for each' },
  { id: 'status', name: 'Your Residence', painted: ['Your Residence'], detail: 'Lighting, climate, security and entertainment at a glance' },
  { id: 'settings', name: 'Settings', painted: ['Settings'], detail: 'Your home’s name and quiet hours' },
  { id: 'more', name: 'More…', painted: ['More…'], detail: 'Every residence tool, device setup and the daily check-in' },
];

export function residenceTool(id: unknown) {
  return RESIDENCE_TOOLS.find(tool => tool.id === id) ?? null;
}

export const DEVICE_KINDS: readonly { id: string; name: string }[] = [
  { id: 'light', name: 'Light' }, { id: 'climate', name: 'Climate' }, { id: 'lock', name: 'Lock' }, { id: 'camera', name: 'Camera' },
  { id: 'sensor', name: 'Sensor' }, { id: 'speaker', name: 'Speaker' }, { id: 'tv', name: 'TV' }, { id: 'plug', name: 'Plug' }, { id: 'blinds', name: 'Blinds' },
];
export const ROOM_TYPES = ['living', 'kitchen', 'bedroom', 'bathroom', 'office', 'dining', 'entrance', 'garage', 'outdoor', 'other'] as const;
export const SECURITY_MODES = ['disarmed', 'home', 'away'] as const;
export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** One line a person can read for a device's recorded settings. */
export function deviceSummary(kind: string, s: Record<string, unknown>): string {
  const onOff = (v: unknown) => (v ? 'On' : 'Off');
  switch (kind) {
    case 'light': return s.on ? `On · ${s.brightness}%` : 'Off';
    case 'climate': return s.on ? `${s.target_c}°C · ${s.mode}` : 'Off';
    case 'lock': return s.locked ? 'Locked' : 'Unlocked';
    case 'camera': return s.recording ? 'Recording' : 'Not recording';
    case 'speaker': return s.on ? `On · volume ${s.volume}` : 'Off';
    case 'blinds': return `${s.open_percent}% open`;
    case 'sensor': return 'Sensor';
    default: return onOff(s.on);
  }
}

/** The one change a tap makes: the device's main switch. Sensors have none. */
export function toggleFor(kind: string, s: Record<string, unknown>): Record<string, unknown> | null {
  if (kind === 'lock') return { locked: !s.locked };
  if (kind === 'camera') return { recording: !s.recording };
  if (kind === 'blinds') return { open_percent: Number(s.open_percent) > 0 ? 0 : 100 };
  if (kind === 'sensor') return null;
  return { on: !s.on };
}

export function residenceMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail && detail.length < 200 && !/[<>]/.test(detail)) return detail;
  return fallback;
}
