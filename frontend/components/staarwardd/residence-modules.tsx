import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { Btn, Card, Choice, Field, Head, Note, Notice, Row, gold, ink, soft } from '@/components/staarwardd/work-modules';
import { DEVICE_KINDS, RESIDENCE_TOOLS, ROOM_TYPES, SECURITY_MODES, WEEK_DAYS, deviceSummary, residenceMessage, toggleFor, type ResidenceToolId } from '@/lib/staarwardd/residence-tools';

/** STAAR Hub / Residence tools (B262). Every room, device, scene and status on these screens is the signed-in account's own
 * record on the server (backend/residence_modules.py). A device's settings are what you asked for; what a linked platform reported is shown beside them. Until linked, they are your
 * record of how it should be. Linked, authorized device commands may have real effects; a security-mode record is not an alarm service. */
type Room = { id: string; name: string; type: string; floor: number; devices: number };
type Device = { id: string; name: string; kind: string; room_id: string; settings: Record<string, unknown>; reported?: Record<string, unknown> | null; platform?: string; availability?: string; reported_fresh?: boolean; simulated?: boolean };
type Scene = { id: string; name: string; time: string | null; days: string[]; security_mode: string | null; actions: { device_id: string; settings: Record<string, unknown> }[]; last_run: string | null; last_attempt?: string; last_run_status?: string };
type Status = { home_name: string; rooms: number; devices: number; all_optimal: boolean; alerts: string[]; lighting: { on: number; total: number };
  climate: { target_c: number[]; zones_on: number }; security: { mode: string; armed: boolean; locks_locked: number; locks: number }; entertainment: { on: number; total: number } };

export const NOT_CONNECTED = 'A device reaches the real world only when it is linked to a connected platform; until then a setting here is your record of how you want it.';

function useResidence() {
  const { api } = useAuth();
  return useCallback(async (path: string, init: RequestInit = {}, fallback = 'That did not work. Try again.') => {
    const response = await api('/api/residence' + path, init);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(residenceMessage(body?.detail, fallback));
    return body;
  }, [api]);
}

/** Shared loading and error handling: a spinner while loading, the server's message when it fails, a retry. */
function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const run = useCallback(async () => { setLoading(true); setError(''); try { setData(await load()); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, [load]);
  // first load: state changes only when the request settles (and never after the screen has gone)
  useEffect(() => { let live = true; load().then(d => { if (live) { setData(d); setLoading(false); } }, e => { if (live) { setError((e as Error).message); setLoading(false); } }); return () => { live = false; }; }, [load]);
  return { data, error, loading, reload: run };
}

function Loading({ loading, error, reload }: { loading: boolean; error: string; reload: () => void }) {
  if (loading) return <ActivityIndicator accessibilityLabel="Loading" color={gold} />;
  if (error) return <View style={{ gap: 8 }}><Notice text={error} /><Row><Btn label="Try again" onPress={reload} /></Row></View>;
  return null;
}

export function StatusTool({ onOpen }: { onOpen: (id: ResidenceToolId) => void }) {
  const residence = useResidence();
  const { data, error, loading, reload } = useLoad<Status>(useCallback(() => residence('/status'), [residence]));
  return <View style={{ gap: 14 }}>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    {data && <>
      <Head>{data.home_name}</Head>
      <Text testID="residence-status-headline" style={{ color: data.all_optimal ? '#7BE0A0' : gold, fontSize: 17 }}>
        {data.devices === 0 ? 'No devices recorded yet' : data.all_optimal ? 'Desired settings: no recorded conflicts' : data.alerts.length + (data.alerts.length === 1 ? ' thing needs a look' : ' things need a look')}
      </Text>
      <Note>This summary describes saved desired settings, not verified physical security or live device state.</Note>
      {data.alerts.map(alert => <Notice key={alert} text={alert} />)}
      <Card><Text style={{ color: ink }}>Lighting · {data.lighting.total ? `${data.lighting.on} of ${data.lighting.total} on` : 'no lights recorded'}</Text></Card>
      <Card><Text style={{ color: ink }}>Climate · {data.climate.target_c.length ? data.climate.target_c.map(t => t + '°C').join(', ') : 'no climate zone on'}</Text></Card>
      <Card><Text style={{ color: ink }}>Security · {data.security.mode === 'disarmed' ? 'Disarmed' : data.security.mode === 'away' ? 'Armed (away)' : 'Armed (home)'}{data.security.locks ? ` · ${data.security.locks_locked} of ${data.security.locks} locks locked` : ''}</Text></Card>
      <Card><Text style={{ color: ink }}>Entertainment · {data.entertainment.total ? `${data.entertainment.on} of ${data.entertainment.total} on` : 'none recorded'}</Text></Card>
      <Row><Btn label="Explore rooms" onPress={() => onOpen('rooms')} /><Btn label="Control devices" onPress={() => onOpen('devices')} /><Btn label="Security center" onPress={() => onOpen('security')} /><Btn label="Refresh" tone={soft} onPress={() => { void reload(); }} /></Row>
    </>}
    <Note>{NOT_CONNECTED}</Note>
  </View>;
}

export function RoomsTool({ onOpen }: { onOpen: (id: ResidenceToolId) => void }) {
  const residence = useResidence();
  const { data, error, loading, reload } = useLoad<{ rooms: Room[] }>(useCallback(() => residence('/rooms'), [residence]));
  const [form, setForm] = useState({ name: '', type: 'living', floor: '1' }), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function add() {
    const floor = Number(form.floor);
    if (!form.name.trim() || !Number.isInteger(floor)) { setNotice('Give the room a name and a whole-number floor.'); return; }
    setBusy(true); setNotice('');
    try { await residence('/rooms', { method: 'POST', body: JSON.stringify({ name: form.name, type: form.type, floor }) }); setForm({ ...form, name: '' }); setNotice('Room added.'); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(room: Room) {
    setBusy(true); try { await residence('/rooms/' + room.id, { method: 'DELETE' }); setNotice(room.name + ' removed.'); await reload(); } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  const floors = [...new Set((data?.rooms ?? []).map(r => r.floor))];
  return <View style={{ gap: 14 }}>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    {floors.map(floor => <View key={floor} style={{ gap: 8 }}>
      <Head>{floor === 1 ? 'Main floor' : floor < 1 ? 'Lower level ' + (1 - floor) : 'Floor ' + floor}</Head>
      {data!.rooms.filter(r => r.floor === floor).map(room => <Card key={room.id}>
        <Text style={{ color: ink, fontSize: 16 }}>{room.name}</Text>
        <Note>{room.type} · {room.devices === 1 ? '1 device' : room.devices + ' devices'}</Note>
        <Row><Btn label="Devices" hint={'Devices in ' + room.name} onPress={() => onOpen('devices')} /><Btn label="Remove" hint={'Remove ' + room.name} tone={soft} disabled={busy} onPress={() => { void remove(room); }} /></Row>
      </Card>)}
    </View>)}
    {data && !data.rooms.length && <Note>No rooms yet. Add the rooms of your home to start.</Note>}
    <Head>Add a room</Head>
    <Row><Field label="Room name" value={form.name} onChange={name => setForm({ ...form, name })} placeholder="Living room" /><Field label="Floor" value={form.floor} onChange={floor => setForm({ ...form, floor })} keyboard="decimal-pad" /></Row>
    <Choice options={[...ROOM_TYPES]} value={form.type} onChange={type => setForm({ ...form, type })} />
    <Row><Btn label="Add room" disabled={busy} onPress={() => { void add(); }} /></Row>
    <Notice text={notice} />
  </View>;
}

type Receipt = { id: string; device_name: string; status: string; simulated: boolean; platform: string; change: Record<string, unknown>; created_at: string; attempts: number; events: { status: string; at: string; detail: string }[] };
type Approval = { id: string; action: string; phrase: string; expires_at: number };
type Platform = { platform: string; label: string; kinds: string[]; simulated: boolean; available: boolean; configured: boolean; note: string };

/** What a receipt means, in words: only "confirmed" means a platform reported the outcome. */
export function receiptLabel(status: string, simulated = false): string {
  if (status === 'confirmed' && simulated) return 'confirmed by simulator only';
  return ({ confirmed: 'done: the device reported it', recorded: 'saved as a record only', awaiting_approval: 'needs your approval below',
    unconfirmed: 'device outcome unconfirmed', not_sent: 'not sent: connection or permission missing', failed: 'command failed; outcome not confirmed',
    timed_out: 'no acknowledgement; check state before retrying', denied: 'denied', approved: 'approved, outcome pending' } as Record<string, string>)[status] ?? status;
}

function sceneLabel(status: string): string {
  return ({ ran: 'all device outcomes confirmed', ran_simulated: 'includes simulated device confirmations', recorded_only: 'saved records only',
    partially_confirmed: 'mixed confirmed and recorded outcomes', incomplete: 'incomplete; check command receipts', needs_approval: 'waiting for your approval',
    skipped_quiet_hours: 'skipped (quiet hours)', missed: 'missed while the scheduler was off', running: 'running; outcome pending' } as Record<string, string>)[status] ?? status;
}

/** Pending security approvals: the account types the exact phrase to unlock, disarm or stop a camera. */
function Approvals({ onDone }: { onDone: () => void }) {
  const residence = useResidence();
  const { data, reload } = useLoad<{ approvals: Approval[] }>(useCallback(() => residence('/approvals'), [residence]));
  const [typed, setTyped] = useState<Record<string, string>>({}), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function decide(a: Approval, ok: boolean) {
    setBusy(true); setNotice('');
    try { const r = ok ? await residence('/approvals/' + a.id + '/approve', { method: 'POST', body: JSON.stringify({ phrase: typed[a.id] ?? '' }) }) : await residence('/approvals/' + a.id + '/deny', { method: 'POST' });
      setNotice(ok ? a.phrase + ': ' + receiptLabel(r.status, r.simulated) + '.' : 'Denied.'); await reload(); onDone(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  if (!data?.approvals.length) return notice ? <Notice text={notice} /> : null;
  return <View style={{ gap: 10 }}>
    <Head>Needs your approval</Head>
    {data.approvals.map(a => <Card key={a.id}>
      <Text style={{ color: gold }}>{a.phrase}</Text>
      <Note>Type “{a.phrase}” to approve. This approval expires in two minutes.</Note>
      <Row><Field label={'Type to approve: ' + a.phrase} value={typed[a.id] ?? ''} onChange={v => setTyped({ ...typed, [a.id]: v })} />
        <Btn label="Approve" hint={'Approve ' + a.phrase} disabled={busy} onPress={() => { void decide(a, true); }} /><Btn label="Deny" hint={'Deny ' + a.phrase} tone={soft} disabled={busy} onPress={() => { void decide(a, false); }} /></Row>
    </Card>)}
    <Notice text={notice} />
  </View>;
}

export function DevicesTool() {
  const residence = useResidence();
  const load = useCallback(async () => { const [r, d, p] = await Promise.all([residence('/rooms'), residence('/devices'), residence('/platforms')]);
    return { rooms: r.rooms as Room[], devices: d.devices as Device[], platforms: p.platforms as Platform[] }; }, [residence]);
  const { data, error, loading, reload } = useLoad(load);
  const [form, setForm] = useState({ name: '', kind: 'light', room: '' }), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [stamp, setStamp] = useState(0);
  const [linking, setLinking] = useState<{ id: string; platform: string; external: string } | null>(null), [checked, setChecked] = useState<{ name: string; status: string }[]>([]);
  const room = form.room || data?.rooms[0]?.id || '';
  async function change(device: Device, settings: Record<string, unknown>, said: string) {
    setBusy(true); setNotice('');
    try { const r = await residence('/devices/' + device.id, { method: 'PATCH', body: JSON.stringify({ settings }) }); setNotice(device.name + ': ' + said + ' (' + receiptLabel(r.receipt.status, r.receipt.simulated) + ').'); await reload(); setStamp(stamp + 1); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function add() {
    if (!form.name.trim() || !room) { setNotice(room ? 'Give the device a name.' : 'Add a room first in My Residence.'); return; }
    setBusy(true); setNotice('');
    try { await residence('/devices', { method: 'POST', body: JSON.stringify({ name: form.name, kind: form.kind, room_id: room }) }); setForm({ ...form, name: '' }); setNotice('Device added.'); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function link() {
    if (!linking) return; setBusy(true); setNotice('');
    try { await residence('/devices/' + linking.id + '/link', { method: 'PATCH', body: JSON.stringify({ platform: linking.platform, external_id: linking.external }) }); setNotice('Linked.'); setLinking(null); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setNotice('');
    try { const r = await residence('/reconcile', { method: 'POST' }); setChecked((r.devices as { name: string; status: string }[]).map(d => ({ name: d.name, status: d.status }))); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(device: Device) { setBusy(true); try { await residence('/devices/' + device.id, { method: 'DELETE' }); setNotice(device.name + ' removed.'); await reload(); } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); } }
  const step = (device: Device, key: string, by: number, low: number, high: number) => {
    const next = Math.min(high, Math.max(low, Number(device.settings[key]) + by));
    return <Btn label={(by > 0 ? '+' : '−') + Math.abs(by)} hint={`${key} ${by > 0 ? 'up' : 'down'} for ${device.name}`} disabled={busy} onPress={() => { void change(device, { [key]: next }, `${key.replace('_c', '').replace('_', ' ')} ${next}`); }} />;
  };
  const platformName = (id: string) => data?.platforms.find(p => p.platform === id)?.label ?? id;
  return <View style={{ gap: 14 }}>
    <Note>Each device shows what you asked for and, once it is linked to a connected platform, what the device itself reported. Unlocking a door or stopping a camera always needs your typed approval.</Note>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    <Approvals key={stamp} onDone={() => { void reload(); }} />
    {data?.rooms.map(r => { const here = data.devices.filter(d => d.room_id === r.id); return here.length ? <View key={r.id} style={{ gap: 8 }}>
      <Head>{r.name}</Head>
      {here.map(device => { const flip = toggleFor(device.kind, device.settings); return <Card key={device.id}>
        <Text testID={'residence-device-' + device.id} style={{ color: ink, fontSize: 16 }}>{device.name} · {deviceSummary(device.kind, device.settings)}</Text>
        <Note>{device.platform && device.platform !== 'none'
          ? `${platformName(device.platform)}${device.simulated ? ' (simulated)' : ''} · ${device.availability ?? 'unknown'} · reported: ${device.reported ? deviceSummary(device.kind, device.reported) : 'nothing yet'}${device.reported && !device.reported_fresh ? ' (historical reading)' : ''}`
          : 'Not linked to a device platform: this is your record of how it should be.'}</Note>
        <Row>
          {flip && <Btn label={device.kind === 'lock' ? (device.settings.locked ? 'Unlock' : 'Lock') : device.kind === 'camera' ? (device.settings.recording ? 'Stop recording' : 'Record') : device.kind === 'blinds' ? (Number(device.settings.open_percent) > 0 ? 'Close' : 'Open') : device.settings.on ? 'Turn off' : 'Turn on'}
            hint={'Change ' + device.name} disabled={busy} onPress={() => { void change(device, flip, deviceSummary(device.kind, { ...device.settings, ...flip }).toLowerCase()); }} />}
          {device.kind === 'light' && <>{step(device, 'brightness', -10, 1, 100)}{step(device, 'brightness', 10, 1, 100)}</>}
          {device.kind === 'climate' && <>{step(device, 'target_c', -1, 10, 32)}{step(device, 'target_c', 1, 10, 32)}</>}
          {device.kind === 'speaker' && <>{step(device, 'volume', -10, 0, 100)}{step(device, 'volume', 10, 0, 100)}</>}
          <Btn label="Link" hint={'Link ' + device.name + ' to a platform'} tone={soft} disabled={busy} onPress={() => setLinking({ id: device.id, platform: data.platforms.find(p => p.kinds.includes(device.kind) && !p.note.includes('no server adapter') && !p.note.includes('on the phone'))?.platform ?? 'none', external: '' })} />
          <Btn label="Remove" hint={'Remove ' + device.name} tone={soft} disabled={busy} onPress={() => { void remove(device); }} />
        </Row>
        {device.kind === 'climate' && <Choice options={['heat', 'cool', 'auto', 'off']} value={String(device.settings.mode)} onChange={mode => { void change(device, { mode }, 'mode ' + mode); }} />}
        {linking?.id === device.id && <View style={{ gap: 8 }}>
          <Choice options={['none', ...data.platforms.filter(p => p.kinds.includes(device.kind)).map(p => p.platform)]} value={linking.platform} onChange={platform => setLinking({ ...linking, platform })} />
          <Note>{linking.platform === 'none' ? 'Unlink: keep only your record.' : data.platforms.find(p => p.platform === linking.platform)?.note}</Note>
          {linking.platform !== 'none' && linking.platform !== 'simulated' && <Field label="Device id on the platform" value={linking.external} onChange={external => setLinking({ ...linking, external })} />}
          <Row><Btn label="Save link" disabled={busy} onPress={() => { void link(); }} /><Btn label="Cancel" tone={soft} onPress={() => setLinking(null)} /></Row>
        </View>}
      </Card>; })}
    </View> : null; })}
    {data && !data.devices.length && <Note>No devices yet.</Note>}
    {!!data?.devices.length && <Row><Btn label="Check devices" hint="Read every linked device's reported state" disabled={busy} onPress={() => { void check(); }} /></Row>}
    {checked.map(c => <Text key={c.name} style={{ color: soft }}>{c.name}: {({ in_sync: 'matches what you asked for', drift: 'differs from what you asked for', unreachable: 'not reachable', not_linked: 'not linked', not_connected: 'platform not connected' } as Record<string, string>)[c.status] ?? c.status}</Text>)}
    <Head>Add a device</Head>
    {data && !data.rooms.length ? <Note>Add a room first in My Residence.</Note> : <>
      <Row><Field label="Device name" value={form.name} onChange={name => setForm({ ...form, name })} placeholder="Floor lamp" /></Row>
      <Choice options={DEVICE_KINDS.map(k => k.name)} value={DEVICE_KINDS.find(k => k.id === form.kind)?.name ?? 'Light'} onChange={name => setForm({ ...form, kind: DEVICE_KINDS.find(k => k.name === name)?.id ?? 'light' })} />
      {data && <Choice options={data.rooms.map(r => r.name)} value={data.rooms.find(r => r.id === room)?.name ?? ''} onChange={name => setForm({ ...form, room: data.rooms.find(r => r.name === name)?.id ?? '' })} />}
      <Row><Btn label="Add device" disabled={busy} onPress={() => { void add(); }} /></Row>
    </>}
    <Notice text={notice} />
  </View>;
}

export function SecurityTool() {
  const residence = useResidence();
  const load = useCallback(async () => { const [s, c] = await Promise.all([residence('/security'), residence('/commands')]); return { ...s, commands: c.commands as Receipt[] } as { mode: string; devices: Device[]; events: { id: string; text: string; at: string }[]; commands: Receipt[] }; }, [residence]);
  const { data, error, loading, reload } = useLoad(load);
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [stamp, setStamp] = useState(0);
  async function setMode(mode: string) {
    setBusy(true); setNotice('');
    try { const r = await residence('/security/mode', { method: 'POST', body: JSON.stringify({ mode }) }); setNotice(r.receipt ? 'Disarming needs your approval below.' : 'Security recorded as ' + mode + '.'); await reload(); setStamp(stamp + 1); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  return <View style={{ gap: 14 }}>
    <Note>No alarm company or emergency service is connected, and no one is ever called from here. Disarming always needs your typed approval.</Note>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    <Approvals key={stamp} onDone={() => { void reload(); }} />
    {data && <>
      <Head>Mode</Head>
      <Choice options={[...SECURITY_MODES]} value={data.mode} onChange={mode => { if (!busy && mode !== data.mode) void setMode(mode); }} />
      <Head>Locks, cameras and sensors</Head>
      {data.devices.map(d => <Card key={d.id}><Text style={{ color: ink }}>{d.name} · {deviceSummary(d.kind, d.settings)}{d.reported ? ' · reported: ' + deviceSummary(d.kind, d.reported) + (!d.reported_fresh ? ' (historical reading)' : '') : ''}</Text></Card>)}
      {!data.devices.length && <Note>None recorded. Add them in Smart Controls.</Note>}
      <Head>Command receipts</Head>
      {data.commands.slice(0, 15).map(c => <Text key={c.id} style={{ color: soft }}>{new Date(c.created_at).toLocaleString()} · {c.device_name}: {receiptLabel(c.status, c.simulated)}{c.simulated ? ' (simulated)' : ''}{c.attempts > 1 ? ` after ${c.attempts} tries` : ''}</Text>)}
      {!data.commands.length && <Note>No commands yet.</Note>}
      <Head>Activity</Head>
      {data.events.slice(0, 20).map(e => <Text key={e.id} style={{ color: soft }}>{new Date(e.at).toLocaleString()} · {e.text}</Text>)}
      {!data.events.length && <Note>Nothing yet.</Note>}
    </>}
    <Notice text={notice} />
  </View>;
}

export function ScenesTool() {
  const residence = useResidence();
  const load = useCallback(async () => { const [s, d] = await Promise.all([residence('/scenes'), residence('/devices')]); return { scenes: s.scenes as Scene[], devices: d.devices as Device[], runs: (s.runs ?? []) as { run_key: string; scene: string; status: string; local_time: string }[] }; }, [residence]);
  const { data, error, loading, reload } = useLoad(load);
  const [form, setForm] = useState({ name: '', time: '', days: [] as string[], mode: 'none', quiet: false, picks: {} as Record<string, boolean> }), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function run(scene: Scene) {
    setBusy(true); setNotice('');
    try { const r = await residence('/scenes/' + scene.id + '/run', { method: 'POST' }); const results = r.results as { ok: boolean; status?: string }[], held = results.filter(x => x.status === 'awaiting_approval').length;
      setNotice(scene.name + ': ' + sceneLabel(r.status) + '.' + (held ? ` ${held} action${held === 1 ? ' needs' : 's need'} your approval in Smart Controls or Security.` : '')); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function add() {
    if (!data) return;
    // each picked device goes to its "on" state (locks locked, cameras recording, blinds open), the usual scene building block
    const actions = data.devices.filter(d => form.picks[d.id] && d.kind !== 'sensor').map(d => ({ device_id: d.id,
      settings: d.kind === 'lock' ? { locked: true } : d.kind === 'camera' ? { recording: true } : d.kind === 'blinds' ? { open_percent: 100 } : { on: true } }));
    if (!form.name.trim()) { setNotice('Give the scene a name.'); return; }
    if (form.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) { setNotice('Use a time like 07:30, or leave it empty.'); return; }
    setBusy(true); setNotice('');
    try { await residence('/scenes', { method: 'POST', body: JSON.stringify({ name: form.name, actions, time: form.time || null, days: form.days, security_mode: form.mode === 'none' ? null : form.mode, allow_in_quiet_hours: form.quiet }) });
      setForm({ name: '', time: '', days: [], mode: 'none', quiet: false, picks: {} }); setNotice('Scene saved.'); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(scene: Scene) { setBusy(true); try { await residence('/scenes/' + scene.id, { method: 'DELETE' }); setNotice(scene.name + ' removed.'); await reload(); } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); } }
  const names = Object.fromEntries((data?.devices ?? []).map(d => [d.id, d.name]));
  return <View style={{ gap: 14 }}>
    <Note>A scene sets several devices at once. Choose Run, or give it a time: it then runs on its days in your time zone while the server’s scheduler is on. Quiet hours skip it unless you allow them. The schedule never unlocks a door or disarms security: that waits for your approval.</Note>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    {data?.scenes.map(scene => <Card key={scene.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{scene.name}{scene.time ? ' · ' + scene.time : ''}{scene.days.length ? ' · ' + scene.days.join(' ') : ''}</Text>
      <Note>{[...scene.actions.map(a => names[a.device_id] ?? 'a removed device'), ...(scene.security_mode ? ['security ' + scene.security_mode] : [])].join(', ')}{scene.last_attempt ? ' · last attempt ' + new Date(scene.last_attempt).toLocaleString() + ': ' + sceneLabel(scene.last_run_status ?? 'unknown') : scene.last_run ? ' · last run ' + new Date(scene.last_run).toLocaleString() : ''}</Note>
      <Row><Btn label="Run" hint={'Run ' + scene.name} disabled={busy} onPress={() => { void run(scene); }} /><Btn label="Remove" hint={'Remove ' + scene.name} tone={soft} disabled={busy} onPress={() => { void remove(scene); }} /></Row>
    </Card>)}
    {data && !data.scenes.length && <Note>No scenes yet.</Note>}
    {!!data?.runs.length && <><Head>Scheduled runs</Head>{data.runs.slice(0, 10).map(run => <Text key={run.run_key} style={{ color: soft }}>{new Date(run.local_time).toLocaleString()} · {run.scene}: {sceneLabel(run.status)}</Text>)}</>}
    <Head>New scene</Head>
    <Row><Field label="Scene name" value={form.name} onChange={name => setForm({ ...form, name })} placeholder="Good night" /><Field label="Time (optional)" value={form.time} onChange={time => setForm({ ...form, time })} placeholder="22:30" /></Row>
    <Row>{WEEK_DAYS.map(day => <Btn key={day} label={day} tone={form.days.includes(day) ? gold : soft} onPress={() => setForm({ ...form, days: form.days.includes(day) ? form.days.filter(d => d !== day) : [...form.days, day] })} />)}</Row>
    <Note>Turn on, lock or open:</Note>
    <Row>{(data?.devices ?? []).filter(d => d.kind !== 'sensor').map(d => <Btn key={d.id} label={(form.picks[d.id] ? '✓ ' : '') + d.name} tone={form.picks[d.id] ? gold : soft} onPress={() => setForm({ ...form, picks: { ...form.picks, [d.id]: !form.picks[d.id] } })} />)}</Row>
    <Note>Security mode:</Note>
    <Choice options={['none', ...SECURITY_MODES]} value={form.mode} onChange={mode => setForm({ ...form, mode })} />
    <Row><Btn label={(form.quiet ? '✓ ' : '') + 'Allow during quiet hours'} tone={form.quiet ? gold : soft} onPress={() => setForm({ ...form, quiet: !form.quiet })} /><Btn label="Save scene" disabled={busy} onPress={() => { void add(); }} /></Row>
    <Notice text={notice} />
  </View>;
}

export function SettingsTool() {
  const residence = useResidence();
  const { data, error, loading, reload } = useLoad<{ home_name: string; quiet_start: string | null; quiet_end: string | null; time_zone: string }>(useCallback(() => residence('/settings'), [residence]));
  const [edits, setForm] = useState<{ home_name: string; quiet_start: string; quiet_end: string; time_zone: string } | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  // the saved values until the person edits them
  const form = edits ?? (data ? { home_name: data.home_name, quiet_start: data.quiet_start ?? '', quiet_end: data.quiet_end ?? '', time_zone: data.time_zone } : null);
  async function save() {
    if (!form) return;
    setBusy(true); setNotice('');
    try { await residence('/settings', { method: 'PATCH', body: JSON.stringify(form) }); setNotice('Settings saved.'); await reload(); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  const router = useRouter();
  return <View style={{ gap: 14 }}>
    <Loading loading={loading && !data} error={error} reload={() => { void reload(); }} />
    {form && <>
      <Row><Field label="Home name" value={form.home_name} onChange={home_name => setForm({ ...form, home_name })} wide /></Row>
      <Row><Field label="Time zone" value={form.time_zone} onChange={time_zone => setForm({ ...form, time_zone })} placeholder="America/Toronto" wide /></Row>
      <Row><Field label="Quiet hours start" value={form.quiet_start} onChange={quiet_start => setForm({ ...form, quiet_start })} placeholder="22:00" /><Field label="Quiet hours end" value={form.quiet_end} onChange={quiet_end => setForm({ ...form, quiet_end })} placeholder="07:00" /></Row>
      <Row><Btn label="Save" disabled={busy} onPress={() => { void save(); }} /><Btn label="Device connections" tone={soft} onPress={() => router.push({ pathname: '/connections', params: { world: 'home' } } as never)} /></Row>
    </>}
    <Note>Temperatures are in degrees Celsius.</Note>
    <Notice text={notice} />
  </View>;
}

export function MoreTool({ onOpen }: { onOpen: (id: ResidenceToolId) => void }) {
  const router = useRouter();
  return <View style={{ gap: 10 }}>
    {RESIDENCE_TOOLS.filter(t => t.id !== 'more').map(tool => <Card key={tool.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{tool.name}</Text><Note>{tool.detail}</Note>
      <Row><Btn label={'Open ' + tool.name} onPress={() => onOpen(tool.id)} /></Row>
    </Card>)}
    <Row><Btn label="Daily check-in" onPress={() => router.push('/checkins' as never)} /><Btn label="Home connections and device setup" onPress={() => router.push({ pathname: '/connections', params: { world: 'home' } } as never)} /></Row>
  </View>;
}
