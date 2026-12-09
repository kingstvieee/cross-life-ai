import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '@/src/auth';
import { backendUrl } from '@/src/backend-config';
import { Btn, Card, Choice, Field, Head, Note, Notice, Row, gold, ink, line, pickFile, sizeLabel, soft, zoneName } from '@/components/staarwardd/work-modules';
import { formatCad, isIsoDay, localToday, parseCadToCents } from '@/lib/staarwardd/work-tools';
import { LEAD_ROWS, PLATFORMS, clockSeconds, normalizeHex, parseHours, studioMessage, type Platform as PlatformId, type StudioToolId } from '@/lib/staarwardd/studio-tools';

/** DIGGITSTAAR AI Content Studio modules (B258). Every number on these screens comes from the signed-in account's own
 * studio records on the server (backend/studio_modules.py), or, for Gmail Connect, from Gmail's label counts through
 * the read-only label connection. Nothing here renders video, posts to a platform or calls an AI provider. */
type Open = (tool: StudioToolId) => void;

function useStudio() {
  const { api } = useAuth();
  return useCallback(async (path: string, init: RequestInit = {}, fallback = 'That did not work. Try again.') => {
    const response = await api('/api/studio' + path, init);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(studioMessage(body?.detail, fallback));
    return body;
  }, [api]);
}

function useDownload() {
  const { api, token } = useAuth();
  return useCallback(async (path: string, name: string) => {
    if (Platform.OS === 'web') {
      const response = await api(path); if (!response.ok) throw new Error('The file could not be downloaded.');
      const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
      link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    const FileSystem = await import('expo-file-system/legacy'), Sharing = await import('expo-sharing');
    const saved = await FileSystem.downloadAsync(backendUrl(path), FileSystem.cacheDirectory + name.replace(/[^\w.\- ]+/g, '_'), { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (saved.status !== 200) throw new Error('The file could not be downloaded.');
    await Sharing.shareAsync(saved.uri);
  }, [api, token]);
}

function Area({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <View style={{ flexBasis: '100%', gap: 4 }}>
    <Text style={{ color: soft, fontSize: 12 }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#8E99AB" multiline
      style={{ minHeight: 64, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: line, borderRadius: 10, color: ink, textAlignVertical: 'top' }} />
  </View>;
}
const Stat = ({ id, label, value }: { id?: string; label: string; value: string }) => <View style={{ flexGrow: 1, flexBasis: 150, padding: 12, borderWidth: 1, borderColor: '#3A4558', borderRadius: 12, gap: 2 }}>
  <Text style={{ color: soft, fontSize: 12 }}>{label}</Text><Text testID={id} style={{ color: gold, fontSize: 20, fontWeight: '700' }}>{value}</Text>
</View>;
const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };
const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); return localToday(new Date(y, m - 1, d + n)); };
const tz = () => '?tz=' + encodeURIComponent(zoneName());
const run = (set: (s: string) => void, busy: (b: boolean) => void, task: () => Promise<unknown>) => { busy(true); set(''); void task().catch(e => set((e as Error).message)).finally(() => busy(false)); };

// ------------------------------------------------------------------ Gmail Connect
type GmailRow = { key: string; name: string; found: boolean; messages_total: number; messages_unread: number; gmail_label?: string };
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.labels';
export function GmailTool() {
  const { api } = useAuth();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean; reconnect_required: boolean } | null>(null);
  const [flow, setFlow] = useState<string | null>(null), [rows, setRows] = useState<GmailRow[] | null>(null), [readAt, setReadAt] = useState('');
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const call = useCallback(async (path: string, method = 'GET') => {
    const response = await api('/api/connections' + path, { method });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(studioMessage(body?.detail, 'Gmail could not be reached.'));
    return body;
  }, [api]);
  const refresh = useCallback(async () => { const data = await call('/gmail/labels'); setRows(data.labels); setReadAt(data.read_at); }, [call]);
  const load = useCallback(async () => {
    const list = await call(''); const gmail = Array.isArray(list) ? list.find((p: { id: string }) => p.id === 'gmail') : null;
    setStatus(gmail ?? null); if (gmail?.connected) await refresh();
  }, [call, refresh]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const connect = () => run(setNotice, setBusy, async () => {
    const started = await call('/gmail/start', 'POST'), url = new URL(started.url);
    // Only Google's own consent screen, asking for the label permission and nothing else.
    if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com' || url.searchParams.get('scope') !== GMAIL_SCOPE) throw new Error('Gmail Connect stopped: unexpected permission request.');
    setFlow(started.flow); await WebBrowser.openBrowserAsync(started.url);
    setNotice('Approve on Google’s screen, then come back and choose Finish Gmail connection.');
  });
  const finish = () => run(setNotice, setBusy, async () => {
    const done = await call('/gmail/finish/' + encodeURIComponent(flow ?? ''), 'POST');
    if (done.readback_verified !== true || done.connected !== true) throw new Error('Gmail access could not be verified. Nothing was connected.');
    setFlow(null); await load(); setNotice('Gmail connected. Label counts are read-only.');
  });
  const label = (r: GmailRow) => r.key === 'inbox' ? r.messages_unread.toLocaleString() + ' unread · ' + r.messages_total.toLocaleString() + ' total'
    : r.messages_total.toLocaleString() + (r.messages_total === 1 ? ' email' : ' emails') + (r.messages_unread ? ' · ' + r.messages_unread.toLocaleString() + ' unread' : '');
  return <View style={{ gap: 14 }}>
    <Text testID="gmail-status" style={{ color: gold, fontSize: 17 }}>{!status ? 'Checking Gmail…' : status.connected ? 'Connected' : status.reconnect_required ? 'Access expired · connect again' : status.configured ? 'Not connected' : 'Waiting for the studio’s Google app registration'}</Text>
    {rows?.map(row => <Card key={row.key}>
      <Text style={{ color: ink, fontSize: 16 }}>{row.name}</Text>
      <Text testID={'gmail-' + row.key} style={{ color: row.found ? gold : soft }}>{row.found ? label(row) : 'No Gmail label named “' + row.name + '” yet. Create it in Gmail and it will count here.'}</Text>
    </Card>)}
    {!!readAt && <Note>Read from Gmail at {new Date(readAt).toLocaleTimeString()}.</Note>}
    <Row>
      {!status?.connected && <Btn label="Connect Gmail" disabled={busy || !status?.configured} onPress={connect} />}
      {!!flow && <Btn label="Finish Gmail connection" disabled={busy} onPress={finish} />}
      {status?.connected && <Btn label="Refresh counts" disabled={busy} onPress={() => run(setNotice, setBusy, refresh)} />}
      {status?.connected && <Btn label="Disconnect Gmail" tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await call('/gmail', 'DELETE'); setRows(null); await load(); setNotice('Gmail disconnected. You can also remove access in your Google account.'); })} />}
    </Row>
    <Notice text={notice} />
    <Note>Gmail Connect uses Google’s label permission only. STAAR Hub sees how many emails each label holds, never a message, subject, sender or attachment.</Note>
  </View>;
}

// ------------------------------------------------------------------ Write Scripts
type Beat = { key: string; name: string; start: number; end: number; text: string; words: number; word_budget: number; over_budget: boolean };
type Script = { id?: string; title: string; platform: PlatformId; platform_name: string; duration: number; beats: Beat[]; words: number; spoken_seconds: number; fits: boolean; missing: string[] };
const BEAT_FIELDS = [['hook', 'Hook', 'The first line on screen'], ['problem', 'Problem', 'What your audience is stuck on'], ['offer', 'Offer', 'What you do about it'],
  ['proof', 'Proof', 'A result, a number, a client'], ['cta', 'Call to action', 'What to do now']] as const;

function BeatTable({ script }: { script: Script }) {
  return <View style={{ gap: 6 }}>
    {script.beats.map(b => <Text key={b.key} testID={'beat-' + b.key} style={{ color: b.over_budget ? gold : soft }}>
      {b.name} · {clockSeconds(b.start)}–{clockSeconds(b.end)} · {b.words} of {b.word_budget} words{b.over_budget ? ' · over by ' + (b.words - b.word_budget) : ''}
    </Text>)}
    <Text testID="script-fit" style={{ color: script.fits ? ink : gold }}>{script.words} words · about {script.spoken_seconds} s spoken · {script.fits ? 'fits ' + script.duration + ' s' : 'too long for ' + script.duration + ' s'}</Text>
  </View>;
}

export function ScriptsTool() {
  const studio = useStudio(), download = useDownload(), router = useRouter();
  const blank = { title: '', platform: 'tiktok' as PlatformId, duration: 30, hook: '', problem: '', offer: '', proof: '', cta: '' };
  const [form, setForm] = useState(blank), [draft, setDraft] = useState<Script | null>(null), [scripts, setScripts] = useState<Script[] | null>(null);
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => setScripts((await studio('/scripts')).scripts), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const body = () => ({ method: 'POST', body: JSON.stringify(form) });
  return <View style={{ gap: 14 }}>
    <Row><Field label="Title" value={form.title} onChange={title => setForm({ ...form, title })} /></Row>
    <Choice options={Object.values(PLATFORMS)} value={PLATFORMS[form.platform]} onChange={name => setForm({ ...form, platform: (Object.keys(PLATFORMS) as PlatformId[]).find(k => PLATFORMS[k] === name) ?? 'tiktok' })} />
    <Choice options={['15 s', '30 s', '45 s', '60 s']} value={form.duration + ' s'} onChange={v => setForm({ ...form, duration: Number(v.split(' ')[0]) })} />
    <Row>{BEAT_FIELDS.map(([key, name, hint]) => <Area key={key} label={name} placeholder={hint} value={form[key]} onChange={v => setForm({ ...form, [key]: v })} />)}</Row>
    <Row>
      <Btn label="Check timing" disabled={busy} onPress={() => run(setNotice, setBusy, async () => setDraft(await studio('/scripts/draft', body())))} />
      <Btn label="Save script" disabled={busy} onPress={() => run(setNotice, setBusy, async () => { const saved = await studio('/scripts', body()); setDraft(saved); setNotice('Script saved.'); await load(); })} />
    </Row>
    {draft && <Card><Head>{draft.title || 'Untitled'} · {draft.platform_name} · {draft.duration} s</Head><BeatTable script={draft} /></Card>}
    <Notice text={notice} />
    <Note>Timed at 150 words a minute. Beats, budgets and captions are worked out from your own words, not written by AI.</Note>
    <Head>Saved scripts</Head>
    <Text testID="scripts-count" style={{ color: gold }}>{scripts ? scripts.length + (scripts.length === 1 ? ' script' : ' scripts') : 'Loading…'}</Text>
    {scripts?.map(s => <Card key={s.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{s.title} · {s.platform_name} · {s.duration} s</Text>
      <Note>{s.words} words · {s.fits ? 'fits' : 'too long'}</Note>
      <Row>
        <Btn label="Download captions (.srt)" hint={'Download captions for ' + s.title} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await download('/api/studio/scripts/' + s.id + '/captions', s.title.replace(/[^A-Za-z0-9]+/g, '-') + '.srt'); setNotice('Captions downloaded.'); })} />
        <Btn label="Discuss with Guardian" hint={'Discuss ' + s.title + ' with Guardian'} onPress={() => router.push({ pathname: '/chat', params: { draft: 'DIGGITSTAAR script "' + s.title + '" for ' + s.platform_name + ', ' + s.duration + ' seconds. ' + s.beats.filter(b => b.text).map(b => b.name + ': ' + b.text).join(' ') + ' Help me sharpen the hook and the call to action. These are my own words.' } } as never)} />
        <Btn label="Remove" hint={'Remove ' + s.title} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/scripts/' + s.id, { method: 'DELETE' }); await load(); })} />
      </Row>
    </Card>)}
  </View>;
}

// ------------------------------------------------------------------ Voice & Narration
type Narration = { text: string; words: number; wpm: number; seconds: number; duration: number; fits: boolean; wpm_to_fit: number; lines: { name: string; start: number; end: number; text: string }[] };
export function VoiceTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [scripts, setScripts] = useState<Script[] | null>(null), [chosen, setChosen] = useState(''), [pace, setPace] = useState('150'), [data, setData] = useState<Narration | null>(null);
  const [notice, setNotice] = useState(''), [speaking, setSpeaking] = useState(false);
  useEffect(() => { void studio('/scripts').then(r => { setScripts(r.scripts); if (r.scripts[0]) setChosen(r.scripts[0].id); }).catch(e => setNotice((e as Error).message)); }, [studio]);
  useEffect(() => { if (chosen) void studio('/scripts/' + chosen + '/narration?wpm=' + pace).then(setData).catch(e => setNotice((e as Error).message)); }, [studio, chosen, pace]);
  useEffect(() => () => { void Speech.stop(); }, []);
  const play = () => { if (!data) return; setSpeaking(true); Speech.speak(data.text, { rate: Number(pace) / 150, onDone: () => setSpeaking(false), onStopped: () => setSpeaking(false), onError: () => { setSpeaking(false); setNotice('This device could not play a spoken preview.'); } }); };
  if (scripts && !scripts.length) return <View style={{ gap: 14 }}><Note>Write and save a script first.</Note><Row><Btn label="Write Scripts" onPress={() => onOpen('scripts')} /></Row></View>;
  return <View style={{ gap: 14 }}>
    {scripts && <Choice options={scripts.map(s => s.title)} value={scripts.find(s => s.id === chosen)?.title ?? ''} onChange={t => setChosen(scripts.find(s => s.title === t)?.id ?? '')} />}
    <Choice options={['130', '150', '170']} value={pace} onChange={setPace} />
    <Note>Words a minute: 130 calm, 150 steady, 170 energetic.</Note>
    {data && <Card>
      <Text testID="narration-time" style={{ color: data.fits ? gold : '#F3B27A', fontSize: 17 }}>{data.seconds} s of narration for a {data.duration} s video · {data.fits ? 'fits' : 'too long'}</Text>
      {!data.fits && <Note>Read at {data.wpm_to_fit} words a minute to fit, or trim the script.</Note>}
      {data.lines.map(l => <Note key={l.name}>{clockSeconds(l.start)} {l.name}: {l.text}</Note>)}
    </Card>}
    <Row>
      <Btn label={speaking ? 'Stop preview' : 'Play spoken preview'} disabled={!data} onPress={() => speaking ? void Speech.stop() : play()} />
    </Row>
    <Notice text={notice} />
    <Note>The preview uses this device’s built-in voice. No voice provider is connected, so nothing is recorded or sent anywhere.</Note>
  </View>;
}

// ------------------------------------------------------------------ Generate Video / Generate Images
type Job = { id: string; kind: 'video' | 'image'; title: string; prompt: string; spec: { width: number; height: number; aspect: string; resolution: string; fps?: number; duration?: number; count?: number; shots?: unknown[]; brand?: { palette: string[] } }; status: string; note: string; created_at: string };
export function JobsTool({ kind }: { kind: 'video' | 'image' }) {
  const studio = useStudio(), download = useDownload();
  const [scripts, setScripts] = useState<Script[]>([]), [jobs, setJobs] = useState<Job[] | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', prompt: '', aspect: kind === 'video' ? '9:16' : '1:1', resolution: '1080p', script: 'No script', duration: '30', count: '4', brand: 'Apply brand' });
  const load = useCallback(async () => setJobs((await studio('/jobs?kind=' + kind)).jobs), [studio, kind]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); if (kind === 'video') void studio('/scripts').then(r => setScripts(r.scripts)).catch(() => {}); }, [load, studio, kind]);
  const save = () => run(setNotice, setBusy, async () => {
    const script = scripts.find(s => s.title === form.script);
    await studio('/jobs', { method: 'POST', body: JSON.stringify({ kind, title: form.title, prompt: form.prompt, aspect: form.aspect, resolution: form.resolution,
      script_id: script?.id ?? '', duration: kind === 'video' && !script ? Number(form.duration) || 0 : 0, count: Number(form.count) || 0, apply_brand: form.brand === 'Apply brand' }) });
    setForm({ ...form, title: '', prompt: '' }); setNotice('Spec saved.'); await load();
  });
  return <View style={{ gap: 14 }}>
    <Row><Field label="Title" value={form.title} onChange={title => setForm({ ...form, title })} /></Row>
    <Area label={kind === 'video' ? 'What the video shows' : 'What the images show'} value={form.prompt} onChange={prompt => setForm({ ...form, prompt })} placeholder={kind === 'video' ? 'Optional when you choose a script' : 'Gold CN Tower at dusk, chrome lettering'} />
    <Choice options={['9:16', '1:1', '4:5', '16:9']} value={form.aspect} onChange={aspect => setForm({ ...form, aspect })} />
    <Choice options={['1080p', '4K']} value={form.resolution} onChange={resolution => setForm({ ...form, resolution })} />
    {kind === 'video' && <Choice options={['No script', ...scripts.map(s => s.title)]} value={form.script} onChange={script => setForm({ ...form, script })} />}
    <Row>
      {kind === 'video' && form.script === 'No script' && <Field label="Length (seconds)" value={form.duration} onChange={duration => setForm({ ...form, duration })} keyboard="decimal-pad" />}
      {kind === 'image' && <Field label="How many images" value={form.count} onChange={count => setForm({ ...form, count })} keyboard="decimal-pad" />}
    </Row>
    <Choice options={['Apply brand', 'No brand']} value={form.brand} onChange={brand => setForm({ ...form, brand })} />
    <Row><Btn label="Save spec" disabled={busy} onPress={save} /></Row>
    <Notice text={notice} />
    <Note>No {kind === 'video' ? 'video' : 'image'} generation provider is connected to this server yet. Specs are saved with exact sizes{kind === 'video' ? ', frame rate and a shot list from your script' : ''}, ready to send once one is.</Note>
    <Text testID={kind + '-specs-count'} style={{ color: gold }}>{jobs ? jobs.length + (jobs.length === 1 ? ' spec' : ' specs') : 'Loading…'}</Text>
    {jobs?.map(j => <Card key={j.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{j.title}</Text>
      <Text testID={'spec-' + j.id} style={{ color: gold }}>{j.spec.width} × {j.spec.height} · {j.spec.aspect} · {j.spec.resolution}{j.kind === 'video' ? ' · ' + j.spec.fps + ' fps · ' + j.spec.duration + ' s · ' + (j.spec.shots?.length ?? 0) + ' shots' : ' · ' + j.spec.count + ' images'}{j.spec.brand ? ' · brand palette ' + j.spec.brand.palette.join(' ') : ''}</Text>
      <Note>Spec ready · not rendered</Note>
      <Row>
        <Btn label="Download spec (.json)" hint={'Download spec for ' + j.title} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await download('/api/studio/jobs/' + j.id + '/spec', j.title.replace(/[^A-Za-z0-9]+/g, '-') + '-spec.json'); setNotice('Spec downloaded.'); })} />
        <Btn label="Remove" hint={'Remove ' + j.title} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/jobs/' + j.id, { method: 'DELETE' }); await load(); })} />
      </Row>
    </Card>)}
  </View>;
}

// ------------------------------------------------------------------ Design & Brand
type BrandView = { configured: boolean; brand: { name: string; tagline: string; colors: { name: string; hex: string }[]; heading_font: string; body_font: string; website: string } | null;
  contrast: { name: string; hex: string; on_white: number; on_black: number; best_text: 'white' | 'black'; aa_text: boolean }[] };
export function BrandTool() {
  const studio = useStudio(), router = useRouter();
  const [form, setForm] = useState({ name: '', tagline: '', heading_font: '', body_font: '', website: '' }), [colors, setColors] = useState(Array.from({ length: 5 }, () => ({ name: '', hex: '' })));
  const [data, setData] = useState<BrandView | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { void studio('/brand').then((v: BrandView) => { setData(v); if (v.brand) { const b = v.brand; setForm({ name: b.name, tagline: b.tagline, heading_font: b.heading_font, body_font: b.body_font, website: b.website }); setColors([...b.colors, ...Array.from({ length: 5 }, () => ({ name: '', hex: '' }))].slice(0, Math.max(5, b.colors.length))); } }).catch(e => setNotice((e as Error).message)); }, [studio]);
  const save = () => run(setNotice, setBusy, async () => {
    const filled = colors.filter(c => c.hex.trim()), bad = filled.find(c => !normalizeHex(c.hex));
    if (bad) throw new Error('“' + bad.hex + '” is not a colour like #D4AF37.');
    setData(await studio('/brand', { method: 'PUT', body: JSON.stringify({ ...form, colors: filled.map(c => ({ name: c.name, hex: normalizeHex(c.hex) })) }) })); setNotice('Brand kit saved.');
  });
  return <View style={{ gap: 14 }}>
    <Row><Field label="Brand name" value={form.name} onChange={name => setForm({ ...form, name })} placeholder="DIGGITSTAAR" /><Field label="Tagline" value={form.tagline} onChange={tagline => setForm({ ...form, tagline })} placeholder="AI Content Studio" /></Row>
    <Row><Field label="Heading font" value={form.heading_font} onChange={heading_font => setForm({ ...form, heading_font })} /><Field label="Body font" value={form.body_font} onChange={body_font => setForm({ ...form, body_font })} /></Row>
    <Row><Field label="Website (https://)" value={form.website} onChange={website => setForm({ ...form, website })} keyboard="url" wide /></Row>
    <Head>Colours</Head>
    {colors.map((c, i) => <Row key={i}>
      <Field label={'Colour ' + (i + 1) + ' name'} value={c.name} onChange={name => setColors(colors.map((x, j) => j === i ? { ...x, name } : x))} placeholder={['Gold', 'White', 'Chrome', 'Night', 'Diamond'][i]} />
      <Field label={'Colour ' + (i + 1) + ' hex'} value={c.hex} onChange={hex => setColors(colors.map((x, j) => j === i ? { ...x, hex } : x))} placeholder={['#D4AF37', '#FFFFFF', '#C0C7D1', '#0B0F1A', '#E8F4FF'][i]} />
      <View style={{ width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: line, backgroundColor: normalizeHex(c.hex) ?? 'transparent' }} />
    </Row>)}
    <Row><Btn label="Save brand kit" disabled={busy} onPress={save} /><Btn label="Canva account and designs" tone={soft} onPress={() => router.push({ pathname: '/connections', params: { world: 'diggitstaar' } } as never)} /></Row>
    <Notice text={notice} />
    {!!data?.contrast.length && <Head>Text contrast</Head>}
    {data?.contrast.map(c => <Card key={c.hex + c.name}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 64, height: 40, borderRadius: 8, backgroundColor: c.hex, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: c.best_text === 'white' ? '#FFFFFF' : '#000000', fontWeight: '700' }}>Aa</Text></View>
        <Text testID={'contrast-' + c.hex.slice(1)} style={{ color: ink, flex: 1 }}>{c.name} {c.hex} · on white {c.on_white}:1 · on black {c.on_black}:1 · use {c.best_text} text{c.aa_text ? '' : ' · too low for body text'}</Text>
      </View>
    </Card>)}
    <Note>Generate Video and Generate Images attach this palette and these fonts to every spec when “Apply brand” is on.</Note>
  </View>;
}

// ------------------------------------------------------------------ Campaign Builder
type Campaign = { id: string; name: string; objective: string; platforms: PlatformId[]; videos: number; per_week: number; start_date: string; budget_cents: number; posts: { n: number; date: string; platform_name: string }[]; weeks: number; end_date: string; cost_per_video_cents: number };
export function CampaignTool() {
  const studio = useStudio();
  const [form, setForm] = useState({ name: '', objective: 'leads', videos: '12', per_week: '3', start: localToday(), budget: '' }), [platforms, setPlatforms] = useState<PlatformId[]>(['tiktok', 'reels', 'shorts']);
  const [list, setList] = useState<Campaign[] | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => setList((await studio('/campaigns')).campaigns), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const create = () => run(setNotice, setBusy, async () => {
    const budget = form.budget.trim() ? parseCadToCents(form.budget) : 0;
    if (budget === null) throw new Error('Enter the budget in dollars, like 6,000.');
    if (!isIsoDay(form.start)) throw new Error('Use a start date like 2026-12-07.');
    await studio('/campaigns', { method: 'POST', body: JSON.stringify({ name: form.name, objective: form.objective, platforms, videos: Number(form.videos) || 0, per_week: Number(form.per_week) || 0, start_date: form.start, budget_cents: budget }) });
    setForm({ ...form, name: '', budget: '' }); setNotice('Campaign planned.'); await load();
  });
  return <View style={{ gap: 14 }}>
    <Row><Field label="Campaign name" value={form.name} onChange={name => setForm({ ...form, name })} /></Row>
    <Choice options={['awareness', 'leads', 'sales', 'launch']} value={form.objective} onChange={objective => setForm({ ...form, objective })} />
    <Row>{(Object.keys(PLATFORMS) as PlatformId[]).map(p => <Pressable key={p} accessibilityRole="checkbox" accessibilityState={{ checked: platforms.includes(p) }} onPress={() => setPlatforms(platforms.includes(p) ? platforms.filter(x => x !== p) : [...platforms, p])}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: platforms.includes(p) ? gold : '#3A4558', backgroundColor: platforms.includes(p) ? '#2A2416' : 'transparent' }}>
      <Text style={{ color: platforms.includes(p) ? gold : soft }}>{PLATFORMS[p]}</Text></Pressable>)}</Row>
    <Row><Field label="Videos" value={form.videos} onChange={videos => setForm({ ...form, videos })} keyboard="decimal-pad" /><Field label="Posts a week" value={form.per_week} onChange={per_week => setForm({ ...form, per_week })} keyboard="decimal-pad" />
      <Field label="Start (YYYY-MM-DD)" value={form.start} onChange={start => setForm({ ...form, start })} /><Field label="Budget (CAD)" value={form.budget} onChange={budget => setForm({ ...form, budget })} keyboard="decimal-pad" /></Row>
    <Row><Btn label="Plan campaign" disabled={busy} onPress={create} /></Row>
    <Notice text={notice} />
    <Note>A planning schedule only. No social account is connected, so nothing is posted.</Note>
    {list?.map(c => <Card key={c.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{c.name} · {c.objective}</Text>
      <Text testID={'campaign-' + c.id} style={{ color: gold }}>{c.videos} videos · {c.per_week} a week · {c.weeks} weeks · {day(c.start_date)} to {day(c.end_date)} · {formatCad(c.cost_per_video_cents)} per video</Text>
      {c.posts.slice(0, 6).map(p => <Note key={p.n}>Video {p.n} · {day(p.date)} · {p.platform_name}</Note>)}
      {c.posts.length > 6 && <Note>…and {c.posts.length - 6} more in Calendar.</Note>}
      <Row><Btn label="Remove" hint={'Remove ' + c.name} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/campaigns/' + c.id, { method: 'DELETE' }); await load(); })} /></Row>
    </Card>)}
  </View>;
}

// ------------------------------------------------------------------ Project Workflow, Projects and Edit & Animate
type Project = { id: string; title: string; client: string; deliverables: number; due_date: string; fee_cents: number; hours_estimate: number; assignee_id: string; assignee: string; stage: string; stage_name: string };
type Stage = { id: string; name: string; count: number; projects: Project[] };
function ProjectCard({ p, busy, onMove }: { p: Project; busy: boolean; onMove?: (p: Project, d: 1 | -1) => void }) {
  return <Card>
    <Text style={{ color: ink, fontSize: 16 }}>{p.title}{p.client ? ' · ' + p.client : ''}</Text>
    <Note>{p.stage_name} · {p.deliverables} deliverable{p.deliverables === 1 ? '' : 's'}{p.due_date ? ' · due ' + day(p.due_date) : ''} · {formatCad(p.fee_cents)}{p.hours_estimate ? ' · ' + p.hours_estimate + ' h' : ''}{p.assignee ? ' · ' + p.assignee : ''}</Note>
    {onMove && <Row>
      {p.stage !== 'brief' && <Btn label="Back" hint={'Move ' + p.title + ' back a stage'} tone={soft} disabled={busy} onPress={() => onMove(p, -1)} />}
      {p.stage !== 'deliver' && <Btn label="Next stage" hint={'Move ' + p.title + ' to the next stage'} disabled={busy} onPress={() => onMove(p, 1)} />}
    </Row>}
  </Card>;
}

export function WorkflowTool() {
  const studio = useStudio();
  const [data, setData] = useState<{ stages: Stage[]; current_stage: string | null; open: number } | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => setData(await studio('/workflow')), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const move = (p: Project, direction: 1 | -1) => run(setNotice, setBusy, async () => { const moved = await studio('/projects/' + p.id + '/move' + tz(), { method: 'POST', body: JSON.stringify({ direction }) }); setNotice(p.title + ' is now in ' + moved.stage_name + '.'); await load(); });
  return <View style={{ gap: 14 }}>
    <Text testID="workflow-open" style={{ color: gold, fontSize: 17 }}>{data ? data.open + (data.open === 1 ? ' open project' : ' open projects') : 'Loading…'}</Text>
    {data?.stages.map((s, i) => <View key={s.id} style={{ gap: 8 }}>
      <Text testID={'stage-' + s.id} style={{ color: s.id === data.current_stage ? gold : ink, fontSize: 17, fontWeight: '700' }}>{i + 1}. {s.name} · {s.count}{s.id === data.current_stage ? ' · current' : ''}</Text>
      {s.projects.map(p => <ProjectCard key={p.id} p={p} busy={busy} onMove={move} />)}
    </View>)}
    <Notice text={notice} />
  </View>;
}

export function ProjectsTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [form, setForm] = useState({ title: '', client: '', deliverables: '1', due: '', fee: '', hours: '', assignee: 'Unassigned' });
  const [projects, setProjects] = useState<Project[] | null>(null), [team, setTeam] = useState<{ id: string; name: string }[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setProjects((await studio('/projects')).projects); setTeam((await studio('/team')).members); }, [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const add = () => run(setNotice, setBusy, async () => {
    const fee = form.fee.trim() ? parseCadToCents(form.fee) : 0, hours = form.hours.trim() ? parseHours(form.hours) : 0;
    if (fee === null) throw new Error('Enter the fee in dollars, like 2,750.');
    if (hours === null) throw new Error('Enter whole hours, like 12.');
    if (form.due && !isIsoDay(form.due)) throw new Error('Use a due date like 2026-12-20.');
    await studio('/projects', { method: 'POST', body: JSON.stringify({ title: form.title, client: form.client, deliverables: Number(form.deliverables) || 0, due_date: form.due, fee_cents: fee, hours_estimate: hours, assignee_id: team.find(m => m.name === form.assignee)?.id ?? '' }) });
    setForm({ ...form, title: '', client: '', fee: '', hours: '' }); setNotice('Project added in Brief & Prep.'); await load();
  });
  return <View style={{ gap: 14 }}>
    <Text testID="projects-count" style={{ color: gold, fontSize: 17 }}>{projects ? projects.length + (projects.length === 1 ? ' project' : ' projects') : 'Loading…'}</Text>
    {projects?.map(p => <View key={p.id}><ProjectCard p={p} busy={busy} />
      <Row><Btn label="Remove" hint={'Remove ' + p.title} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/projects/' + p.id, { method: 'DELETE' }); await load(); })} /></Row></View>)}
    <Head>Add a project</Head>
    <Row><Field label="Project title" value={form.title} onChange={title => setForm({ ...form, title })} /><Field label="Client" value={form.client} onChange={client => setForm({ ...form, client })} /></Row>
    <Row><Field label="Deliverables" value={form.deliverables} onChange={deliverables => setForm({ ...form, deliverables })} keyboard="decimal-pad" /><Field label="Due (YYYY-MM-DD)" value={form.due} onChange={due => setForm({ ...form, due })} />
      <Field label="Fee (CAD)" value={form.fee} onChange={fee => setForm({ ...form, fee })} keyboard="decimal-pad" /><Field label="Hours" value={form.hours} onChange={hours => setForm({ ...form, hours })} keyboard="decimal-pad" /></Row>
    <Choice options={['Unassigned', ...team.map(m => m.name)]} value={form.assignee} onChange={assignee => setForm({ ...form, assignee })} />
    <Row><Btn label="Add project" disabled={busy} onPress={add} /><Btn label="Project Workflow" tone={soft} onPress={() => onOpen('workflow')} /><Btn label="Team" tone={soft} onPress={() => onOpen('team')} /></Row>
    <Notice text={notice} />
  </View>;
}

export function EditorTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio(), download = useDownload();
  const [editing, setEditing] = useState<Project[] | null>(null), [scripts, setScripts] = useState<Script[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { void Promise.all([studio('/workflow'), studio('/scripts')]).then(([w, s]) => { setEditing((w.stages as Stage[]).find(x => x.id === 'edit')?.projects ?? []); setScripts(s.scripts); }).catch(e => setNotice((e as Error).message)); }, [studio]);
  const tones = ['#7FD0FF', '#C69CFF', '#F1C46B', '#8EE3C8', '#FF9EC7'];
  return <View style={{ gap: 14 }}>
    <Text testID="editor-count" style={{ color: gold, fontSize: 17 }}>{editing ? editing.length + (editing.length === 1 ? ' project in Edit & Animate' : ' projects in Edit & Animate') : 'Loading…'}</Text>
    {editing?.map(p => <ProjectCard key={p.id} p={p} busy={busy} />)}
    <Head>Timelines</Head>
    {!scripts.length && <Note>Save a script in Write Scripts to see it on a timeline.</Note>}
    {scripts.map(s => <Card key={s.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{s.title} · {s.duration} s</Text>
      <View accessibilityLabel={'Timeline for ' + s.title} style={{ flexDirection: 'row', height: 34, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: line }}>
        {s.beats.map((b, i) => <View key={b.key} style={{ flex: b.end - b.start, backgroundColor: tones[i % tones.length] + (b.text ? 'CC' : '33'), justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text numberOfLines={1} style={{ color: '#081018', fontSize: 11, fontWeight: '700' }}>{b.name}</Text></View>)}
      </View>
      <Note>{s.beats.map(b => clockSeconds(b.start)).join(' · ')} · {clockSeconds(s.duration)}</Note>
      <Row><Btn label="Download captions (.srt)" hint={'Download captions for ' + s.title} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await download('/api/studio/scripts/' + s.id + '/captions', s.title.replace(/[^A-Za-z0-9]+/g, '-') + '.srt'); setNotice('Captions downloaded.'); })} /></Row>
    </Card>)}
    <Row><Btn label="Project Workflow" tone={soft} onPress={() => onOpen('workflow')} /><Btn label="Generate Video" tone={soft} onPress={() => onOpen('video')} /></Row>
    <Notice text={notice} />
    <Note>Captions import as subtitles in Premiere Pro and DaVinci Resolve. Editing itself happens in your editor.</Note>
  </View>;
}

// ------------------------------------------------------------------ Leads & Opportunities
type Lead = { id: string; name: string; company: string; source: string; value_cents: number; stage: string; stage_name: string; next_step: string; project_id: string };
type LeadSummary = { stages: { id: string; name: string; count: number }[]; pipeline_value_cents: number; won_value_cents: number; win_rate: number | null };
const NEXT: Record<string, string> = { new: 'active', active: 'proposal', proposal: 'negotiation', negotiation: 'won' };
export function LeadsTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [data, setData] = useState<{ summary: LeadSummary; leads: Lead[] } | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', company: '', email: '', source: 'gmail', value: '', stage: 'new' });
  const load = useCallback(async () => setData(await studio('/leads')), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const add = () => run(setNotice, setBusy, async () => {
    const value = form.value.trim() ? parseCadToCents(form.value) : 0;
    if (value === null) throw new Error('Enter the value in dollars, like 4,500.');
    await studio('/leads', { method: 'POST', body: JSON.stringify({ ...form, value_cents: value }) }); setForm({ ...form, name: '', company: '', email: '', value: '' }); setNotice('Lead added.'); await load();
  });
  const patch = (l: Lead, stage: string) => run(setNotice, setBusy, async () => { await studio('/leads/' + l.id, { method: 'PATCH', body: JSON.stringify({ stage }) }); await load(); });
  return <View style={{ gap: 14 }}>
    {data && <Row>{LEAD_ROWS.map((name, i) => <Stat key={name} id={'lead-row-' + i} label={name} value={String(data.summary.stages.find(s => s.name === name)?.count ?? 0)} />)}</Row>}
    {data && <Text testID="pipeline-value" style={{ color: gold }}>Open pipeline {formatCad(data.summary.pipeline_value_cents)} · won {formatCad(data.summary.won_value_cents)}{data.summary.win_rate !== null ? ' · win rate ' + Math.round(data.summary.win_rate * 100) + '%' : ''}</Text>}
    {data?.leads.map(l => <Card key={l.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{l.name}{l.company ? ' · ' + l.company : ''}</Text>
      <Note>{l.stage_name} · {formatCad(l.value_cents)} · from {l.source}{l.next_step ? ' · next: ' + l.next_step : ''}</Note>
      <Row>
        {NEXT[l.stage] && NEXT[l.stage] !== 'won' && <Btn label="Advance" hint={'Advance ' + l.name} disabled={busy} onPress={() => patch(l, NEXT[l.stage])} />}
        {l.stage !== 'lost' && !l.project_id && <Btn label="Convert to project" hint={'Convert ' + l.name + ' to a project'} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { const r = await studio('/leads/' + l.id + '/convert', { method: 'POST', body: '{}' }); setNotice(r.project.title + ' added to Projects.'); await load(); })} />}
        {l.stage !== 'lost' && l.stage !== 'won' && <Btn label="Mark lost" hint={'Mark ' + l.name + ' lost'} tone={soft} disabled={busy} onPress={() => patch(l, 'lost')} />}
        {!!l.project_id && <Btn label="Open Projects" tone={soft} onPress={() => onOpen('projects')} />}
      </Row>
    </Card>)}
    <Head>Add a lead</Head>
    <Row><Field label="Contact name" value={form.name} onChange={name => setForm({ ...form, name })} /><Field label="Company" value={form.company} onChange={company => setForm({ ...form, company })} />
      <Field label="Email" value={form.email} onChange={email => setForm({ ...form, email })} keyboard="email-address" /><Field label="Value (CAD)" value={form.value} onChange={value => setForm({ ...form, value })} keyboard="decimal-pad" /></Row>
    <Choice options={['gmail', 'referral', 'website', 'social', 'event', 'other']} value={form.source} onChange={source => setForm({ ...form, source })} />
    <Row><Btn label="Add lead" disabled={busy} onPress={add} /></Row>
    <Notice text={notice} />
  </View>;
}

// ------------------------------------------------------------------ Tools & Integrations
const STATUS: Record<string, string> = { connected: 'Connected', ready_to_connect: 'Ready to connect', reconnect: 'Access expired · reconnect', not_configured: 'Needs the server app registration',
  available: 'Available', key_not_set: 'Not set up on this server yet', file_export: 'File export ready', not_connected: 'Not connected' };
export function IntegrationsTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio(), router = useRouter();
  const [list, setList] = useState<{ id: string; name: string; status: string; detail: string }[] | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void studio('/integrations').then(r => setList(r.integrations)).catch(e => setNotice((e as Error).message)); }, [studio]);
  return <View style={{ gap: 10 }}>
    {list?.map(i => <Card key={i.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{i.name}</Text>
      <Text testID={'integration-' + i.id} style={{ color: i.status === 'connected' || i.status === 'available' || i.status === 'file_export' ? gold : soft }}>{STATUS[i.status] ?? i.status}</Text>
      <Note>{i.detail}</Note>
      {i.id === 'gmail' && <Row><Btn label="Gmail Connect" onPress={() => onOpen('gmail')} /></Row>}
      {i.id === 'canva' && <Row><Btn label="Canva account and designs" onPress={() => router.push({ pathname: '/connections', params: { world: 'diggitstaar' } } as never)} /></Row>}
      {(i.id === 'premiere' || i.id === 'resolve') && <Row><Btn label="Write Scripts" tone={soft} onPress={() => onOpen('scripts')} /></Row>}
    </Card>)}
    <Notice text={notice} />
  </View>;
}

// ------------------------------------------------------------------ Dashboard, Workload, Calendar, Analytics, Team
export function DashboardTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [d, setD] = useState<{ open_projects: number; overdue: number; stages: { id: string; name: string; count: number }[]; next_due: Project[]; leads: LeadSummary; posts_this_week: { date: string; campaign: string; platform: string }[]; team: number; gmail_connected: boolean } | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { void studio('/dashboard' + tz()).then(setD).catch(e => setNotice((e as Error).message)); }, [studio]);
  if (!d) return <><Note>Loading…</Note><Notice text={notice} /></>;
  return <View style={{ gap: 14 }}>
    <Row><Stat id="dash-open" label="Open projects" value={String(d.open_projects)} /><Stat label="Overdue" value={String(d.overdue)} /><Stat id="dash-pipeline" label="Open pipeline" value={formatCad(d.leads.pipeline_value_cents)} /><Stat label="Posts this week" value={String(d.posts_this_week.length)} /></Row>
    <Head>Project Workflow</Head>
    <Row>{d.stages.map(s => <Stat key={s.id} label={s.name} value={String(s.count)} />)}</Row>
    <Head>Next due</Head>
    {d.next_due.length ? d.next_due.map(p => <ProjectCard key={p.id} p={p} busy={false} />) : <Note>Nothing due. Add a project in Projects.</Note>}
    <Head>Leads & Opportunities</Head>
    <Row>{LEAD_ROWS.map(name => <Stat key={name} label={name} value={String(d.leads.stages.find(s => s.name === name)?.count ?? 0)} />)}</Row>
    <Note>Gmail {d.gmail_connected ? 'connected' : 'not connected'} · {d.team} on the team</Note>
    <Row>{(['projects', 'workflow', 'leads', 'calendar', 'gmail'] as StudioToolId[]).map(t => <Btn key={t} label={{ projects: 'Projects', workflow: 'Project Workflow', leads: 'Leads & Opportunities', calendar: 'Calendar', gmail: 'Gmail Connect' }[t as string] ?? t} tone={soft} onPress={() => onOpen(t)} />)}</Row>
  </View>;
}

export function WorkloadTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [start, setStart] = useState(localToday()), [data, setData] = useState<{ from: string; to: string; members: { id: string; name: string; role: string; capacity_hours: number; load_hours: number; utilisation: number; over_capacity: boolean; projects: string[] }[]; unassigned_hours: number } | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void studio('/workload' + tz() + '&start=' + start).then(setData).catch(e => setNotice((e as Error).message)); }, [studio, start]);
  return <View style={{ gap: 14 }}>
    <Row><Btn label="Earlier week" onPress={() => setStart(addDays(start, -7))} /><Btn label="This week" onPress={() => setStart(localToday())} /><Btn label="Later week" onPress={() => setStart(addDays(start, 7))} /></Row>
    {data && <Head>{day(data.from)} to {day(data.to)}</Head>}
    {data?.members.map(m => <Card key={m.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{m.name}{m.role ? ' · ' + m.role : ''}</Text>
      <Text testID={'load-' + m.id} style={{ color: m.over_capacity ? '#F3B27A' : gold }}>{m.load_hours} h of {m.capacity_hours} h · {Math.round(m.utilisation * 100)}%{m.over_capacity ? ' · over capacity' : ''}</Text>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: '#1D2533', overflow: 'hidden' }}><View style={{ width: `${Math.min(100, Math.round(m.utilisation * 100))}%`, height: 8, backgroundColor: m.over_capacity ? '#F3B27A' : gold }} /></View>
      {!!m.projects.length && <Note>{m.projects.join(' · ')}</Note>}
    </Card>)}
    {data && <Note>Unassigned: {data.unassigned_hours} h. Open-project hours are spread evenly from today to each due date.</Note>}
    {data && !data.members.length && <Row><Btn label="Add your team" onPress={() => onOpen('team')} /></Row>}
    <Notice text={notice} />
  </View>;
}

export function CalendarTool() {
  const studio = useStudio(), router = useRouter();
  const [data, setData] = useState<{ items: { date: string; kind: string; title: string; detail: string }[] } | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void studio('/calendar' + tz() + '&days=30').then(setData).catch(e => setNotice((e as Error).message)); }, [studio]);
  return <View style={{ gap: 10 }}>
    <Text testID="calendar-count" style={{ color: gold, fontSize: 17 }}>{data ? data.items.length + ' in the next 30 days' : 'Loading…'}</Text>
    {data?.items.map((i, n) => <Card key={n}><Text style={{ color: ink }}>{day(i.date)} · {i.kind === 'due' ? 'Due' : 'Post'} · {i.title}</Text><Note>{i.detail}</Note></Card>)}
    <Row><Btn label="Connect Google or Microsoft Calendar" tone={soft} onPress={() => router.push({ pathname: '/connections', params: { world: 'diggitstaar' } } as never)} /></Row>
    <Notice text={notice} />
  </View>;
}

export function AnalyticsTool() {
  const studio = useStudio();
  const [a, setA] = useState<{ projects: { total: number; delivered: number; deliverables: number; booked_cents: number; delivered_revenue_cents: number; average_fee_cents: number; on_time_rate: number | null }; leads: LeadSummary; content: { scripts: number; video_specs: number; image_specs: number; campaigns: number; posts_next_30_days: number } } | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void studio('/analytics' + tz()).then(setA).catch(e => setNotice((e as Error).message)); }, [studio]);
  if (!a) return <><Note>Loading…</Note><Notice text={notice} /></>;
  const pct = (v: number | null) => v === null ? 'none yet' : Math.round(v * 100) + '%';
  return <View style={{ gap: 14 }}>
    <Row><Stat id="an-booked" label="Booked" value={formatCad(a.projects.booked_cents)} /><Stat id="an-revenue" label="Delivered revenue" value={formatCad(a.projects.delivered_revenue_cents)} /><Stat label="Average fee" value={formatCad(a.projects.average_fee_cents)} /></Row>
    <Row><Stat id="an-pipeline" label="Open pipeline" value={formatCad(a.leads.pipeline_value_cents)} /><Stat id="an-win" label="Win rate" value={pct(a.leads.win_rate)} /><Stat label="On-time delivery" value={pct(a.projects.on_time_rate)} /></Row>
    <Row><Stat label="Projects" value={String(a.projects.total)} /><Stat label="Delivered" value={String(a.projects.delivered)} /><Stat label="Deliverables" value={String(a.projects.deliverables)} /></Row>
    <Row><Stat label="Scripts" value={String(a.content.scripts)} /><Stat label="Video specs" value={String(a.content.video_specs)} /><Stat label="Image specs" value={String(a.content.image_specs)} /><Stat label="Posts next 30 days" value={String(a.content.posts_next_30_days)} /></Row>
    <Note>Worked out from your studio records. Platform views and engagement need a social account connection, which this build does not have.</Note>
  </View>;
}

export function TeamTool() {
  const studio = useStudio();
  const [form, setForm] = useState({ name: '', role: '', capacity: '35' }), [members, setMembers] = useState<{ id: string; name: string; role: string; capacity_hours: number }[] | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => setMembers((await studio('/team')).members), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  return <View style={{ gap: 14 }}>
    <Text testID="team-count" style={{ color: gold, fontSize: 17 }}>{members ? members.length + (members.length === 1 ? ' person' : ' people') : 'Loading…'}</Text>
    {members?.map(m => <Card key={m.id}><Text style={{ color: ink, fontSize: 16 }}>{m.name}{m.role ? ' · ' + m.role : ''}</Text><Note>{m.capacity_hours} h a week</Note>
      <Row><Btn label="Remove" hint={'Remove ' + m.name} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/team/' + m.id, { method: 'DELETE' }); await load(); })} /></Row></Card>)}
    <Row><Field label="Name" value={form.name} onChange={name => setForm({ ...form, name })} /><Field label="Role" value={form.role} onChange={role => setForm({ ...form, role })} /><Field label="Hours a week" value={form.capacity} onChange={capacity => setForm({ ...form, capacity })} keyboard="decimal-pad" /></Row>
    <Row><Btn label="Add to team" disabled={busy} onPress={() => run(setNotice, setBusy, async () => { const hours = parseHours(form.capacity, 80); if (!hours) throw new Error('Weekly capacity is 1 to 80 hours.'); await studio('/team', { method: 'POST', body: JSON.stringify({ name: form.name, role: form.role, capacity_hours: hours }) }); setForm({ name: '', role: '', capacity: '35' }); await load(); })} /></Row>
    <Notice text={notice} />
  </View>;
}

// ------------------------------------------------------------------ Assets
type Asset = { id: string; name: string; type: string; size: number; uploaded_at: string };
export function AssetsTool() {
  const studio = useStudio(), download = useDownload();
  const [data, setData] = useState<{ assets: Asset[]; total_bytes: number; limits: { types: string[] } } | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => setData(await studio('/assets')), [studio]);
  useEffect(() => { void load().catch(e => setNotice((e as Error).message)); }, [load]);
  const add = () => run(setNotice, setBusy, async () => {
    const file = await pickFile(); if (!file) return;
    const form = new FormData(); form.append('file', file.part, file.name);
    await studio('/assets', { method: 'POST', body: form }, 'The file could not be saved.'); setNotice(file.name + ' saved.'); await load();
  });
  return <View style={{ gap: 14 }}>
    <Text testID="assets-count" style={{ color: gold, fontSize: 17 }}>{data ? data.assets.length + (data.assets.length === 1 ? ' file · ' : ' files · ') + sizeLabel(data.total_bytes) : 'Loading files…'}</Text>
    <Row><Btn label="Add a file" disabled={busy} onPress={add} /></Row>
    <Note>Up to 12 MB each: {(data?.limits.types ?? []).join(', ')}. Files stay on your STAAR account and are only ever downloaded, never opened by the Hub.</Note>
    {data?.assets.map(a => <Card key={a.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{a.name}</Text>
      <Note>{sizeLabel(a.size)} · {a.type} · added {new Date(a.uploaded_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Note>
      <Row><Btn label="Download" hint={'Download ' + a.name} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await download('/api/studio/assets/' + a.id + '/download', a.name); setNotice(a.name + ' downloaded.'); })} />
        <Btn label="Remove" hint={'Remove ' + a.name} tone={soft} disabled={busy} onPress={() => run(setNotice, setBusy, async () => { await studio('/assets/' + a.id, { method: 'DELETE' }); setNotice(a.name + ' removed.'); await load(); })} /></Row>
    </Card>)}
    <Notice text={notice} />
  </View>;
}

// ------------------------------------------------------------------ Visit DIGGITSTAAR.com
export function WebsiteTool({ onOpen }: { onOpen: Open }) {
  const studio = useStudio();
  const [site, setSite] = useState<string | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void studio('/brand').then((v: BrandView) => setSite(v.brand?.website ?? '')).catch(e => setNotice((e as Error).message)); }, [studio]);
  return <View style={{ gap: 14 }}>
    {site === null ? <Note>Loading…</Note> : site ? <>
      <Text testID="website" style={{ color: gold, fontSize: 17 }}>{site}</Text>
      <Row><Btn label="Open website" onPress={() => { void Linking.openURL(site).catch(() => setNotice('This device could not open the link.')); }} /></Row>
      <Note>Opens outside STAAR Hub in your browser.</Note>
    </> : <>
      <Note>No studio website saved yet. Add it in Design & Brand and this button will open it.</Note>
      <Row><Btn label="Design & Brand" onPress={() => onOpen('brand')} /></Row>
    </>}
    <Notice text={notice} />
  </View>;
}
