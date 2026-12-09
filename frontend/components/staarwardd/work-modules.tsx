import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useAuth } from '@/src/auth';
import { backendUrl } from '@/src/backend-config';
import { formatCad, formatHours, isIsoDay, localToday, parseCadToCents, parseClock, workMessage, type WorkToolId } from '@/lib/staarwardd/work-tools';

/** STAAR Work functional modules. Every list and total on these screens comes from the signed-in account's own
 * records on the server (backend/work_modules.py). Nothing here contacts an employer, bank or HR system. */
export const zoneName = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto'; } catch { return 'America/Toronto'; } };
export const ink = '#F1F4F8', soft = '#C5CEDB', gold = '#F1DDAF', line = '#74664C';

function useWork() {
  const { api } = useAuth();
  return useCallback(async (path: string, init: RequestInit = {}, fallback = 'That did not work. Try again.') => {
    const response = await api('/api/work' + path, init);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(workMessage(body?.detail, fallback));
    return body;
  }, [api]);
}

export function Btn({ label, onPress, disabled = false, tone = gold, hint }: { label: string; onPress: () => void; disabled?: boolean; tone?: string; hint?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} disabled={disabled} onPress={onPress}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: line, opacity: disabled ? 0.45 : 1 }}>
    <Text style={{ color: tone, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}
export function Field({ label, value, onChange, placeholder, wide = false, keyboard }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean; keyboard?: 'default' | 'decimal-pad' | 'email-address' | 'url' }) {
  // B265: flexBasis is the main-axis size, so in a column (a Card, a tool panel) a basis of 150 or 100% became a fixed
  // height and pushed the next controls on top of other content. A minimum width wraps the same way in a row and
  // leaves the height to the content in a column.
  return <View style={{ flexGrow: 1, flexBasis: 'auto', minWidth: wide ? '100%' : 150, gap: 4 }}>
    <Text style={{ color: soft, fontSize: 12 }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#8E99AB" autoCapitalize="none" keyboardType={keyboard ?? 'default'}
      style={{ minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: line, borderRadius: 10, color: ink }} />
  </View>;
}
export const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>{children}</View>;
export const Card = ({ children }: { children: ReactNode }) => <View style={{ padding: 14, gap: 6, borderWidth: 1, borderColor: '#3A4558', borderRadius: 14 }}>{children}</View>;
export const Head = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={{ color: ink, fontSize: 19, fontWeight: '700' }}>{children}</Text>;
export const Note = ({ children }: { children: ReactNode }) => <Text style={{ color: soft, lineHeight: 21 }}>{children}</Text>;
export const Notice = ({ text }: { text: string }) => text ? <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ color: gold, lineHeight: 21 }}>{text}</Text> : null;
export const Choice = ({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) => <Row>
  {options.map(option => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected: option === value }} onPress={() => onChange(option)}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: option === value ? gold : '#3A4558', backgroundColor: option === value ? '#2A2416' : 'transparent' }}>
    <Text style={{ color: option === value ? gold : soft }}>{option}</Text></Pressable>)}
</Row>;
const shiftDay = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return localToday(new Date(y, m - 1, d + days)); };
const dayLabel = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };

type Shift = { id: string; date: string; start: string; end: string; minutes: number; title: string; location: string; already_in_schedule?: boolean };

export function ScheduleTool() {
  const work = useWork();
  const [start, setStart] = useState(localToday()), [data, setData] = useState<{ shifts: Shift[]; total_minutes: number; overlaps: string[][]; to: string } | null>(null);
  const [form, setForm] = useState({ date: localToday(), start: '09:00', end: '17:00', title: '', location: '' }), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async (from: string) => { try { setData(await work('/shifts?days=7&start=' + from + '&tz=' + encodeURIComponent(zoneName()))); } catch (e) { setNotice((e as Error).message); } }, [work]);
  useEffect(() => { void load(start); }, [load, start]);
  async function add() {
    const from = parseClock(form.start), to = parseClock(form.end);
    if (!isIsoDay(form.date) || !from || !to) { setNotice('Use a date like 2026-12-07 and times like 09:00 or 5:30 pm.'); return; }
    setBusy(true); setNotice('');
    try { await work('/shifts', { method: 'POST', body: JSON.stringify({ ...form, start: from, end: to }) }); setForm({ ...form, title: '', location: '' }); setNotice('Shift added.'); await load(start); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(id: string) { setBusy(true); try { await work('/shifts/' + id, { method: 'DELETE' }); setNotice('Shift removed.'); await load(start); } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); } }
  const clash = new Set((data?.overlaps ?? []).flat());
  return <View style={{ gap: 14 }}>
    <Row><Btn label="Earlier week" onPress={() => setStart(shiftDay(start, -7))} /><Btn label="This week" onPress={() => setStart(localToday())} /><Btn label="Later week" onPress={() => setStart(shiftDay(start, 7))} /></Row>
    <Head>{dayLabel(start)} to {dayLabel(data?.to ?? shiftDay(start, 6))}</Head>
    <Text testID="schedule-total" style={{ color: gold, fontSize: 17 }}>{data ? data.shifts.length + (data.shifts.length === 1 ? ' shift · ' : ' shifts · ') + formatHours(data.total_minutes) : 'Loading shifts…'}</Text>
    {!!data?.overlaps.length && <Notice text={data.overlaps.length + (data.overlaps.length === 1 ? ' pair of shifts overlaps.' : ' pairs of shifts overlap.')} />}
    {data?.shifts.map(shift => <Card key={shift.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{dayLabel(shift.date)} · {shift.start}–{shift.end} · {shift.title}</Text>
      <Note>{formatHours(shift.minutes)}{shift.location ? ' · ' + shift.location : ''}{clash.has(shift.id) ? ' · overlaps another shift' : ''}</Note>
      <Row><Btn label="Remove" hint={'Remove ' + shift.title + ' on ' + shift.date} tone={soft} disabled={busy} onPress={() => { void remove(shift.id); }} /></Row>
    </Card>)}
    {data && !data.shifts.length && <Note>No shifts in this week.</Note>}
    <Head>Add a shift</Head>
    <Row><Field label="Date (YYYY-MM-DD)" value={form.date} onChange={date => setForm({ ...form, date })} /><Field label="Start" value={form.start} onChange={v => setForm({ ...form, start: v })} /><Field label="End" value={form.end} onChange={v => setForm({ ...form, end: v })} /></Row>
    <Row><Field label="Role or shift name" value={form.title} onChange={title => setForm({ ...form, title })} /><Field label="Location" value={form.location} onChange={location => setForm({ ...form, location })} /></Row>
    <Row><Btn label="Add shift" disabled={busy} onPress={() => { void add(); }} /></Row>
    <Notice text={notice} />
    <Note>An end time at or before the start counts as an overnight shift.</Note>
  </View>;
}

type Task = { id: string; title: string; priority: string; needs_you?: boolean; done?: boolean };
export function ProjectsTool() {
  const { api } = useAuth();
  const [state, setState] = useState<Record<string, unknown> | null>(null), [title, setTitle] = useState(''), [priority, setPriority] = useState('high'), [needsYou, setNeedsYou] = useState(false), [notice, setNotice] = useState('');
  useEffect(() => { void api('/api/portal/work/state').then(async r => { if (!r.ok) throw new Error(); setState((await r.json()).data ?? {}); }).catch(() => setNotice('Could not load your tasks.')); }, [api]);
  const tasks: Task[] = Array.isArray(state?.tasks) ? (state!.tasks as Task[]).filter(t => t && typeof t.title === 'string') : [];
  async function save(next: Task[], done: string) {
    const data = { ...(state ?? {}), tasks: next }; const before = state; setState(data);
    try { const r = await api('/api/portal/work/state', { method: 'POST', body: JSON.stringify({ data }) }); if (!r.ok) throw new Error(); setNotice(done); }
    catch { setState(before); setNotice('Could not save. Your tasks are unchanged.'); }
  }
  const open = tasks.filter(t => !t.done);
  return <View style={{ gap: 14 }}>
    <Text testID="projects-count" style={{ color: gold, fontSize: 17 }}>{state ? open.length + ' open · ' + (tasks.length - open.length) + ' done' : 'Loading tasks…'}</Text>
    {tasks.map(task => <Card key={task.id}>
      <Text style={{ color: ink, fontSize: 16, textDecorationLine: task.done ? 'line-through' : 'none', opacity: task.done ? 0.55 : 1 }}>{task.title}</Text>
      <Note>{String(task.priority || 'medium').toUpperCase()}{task.needs_you && !task.done ? ' · NEEDS YOU' : ''}</Note>
      <Row><Btn label={task.done ? 'Reopen' : 'Mark done'} hint={(task.done ? 'Reopen ' : 'Mark done ') + task.title} onPress={() => { void save(tasks.map(t => t.id === task.id ? { ...t, done: !t.done } : t), task.done ? 'Task reopened.' : 'Task done.'); }} />
        <Btn label="Remove" hint={'Remove ' + task.title} tone={soft} onPress={() => { void save(tasks.filter(t => t.id !== task.id), 'Task removed.'); }} /></Row>
    </Card>)}
    <Head>Add a task</Head>
    <Row><Field label="Task or project" value={title} onChange={setTitle} wide /></Row>
    <Choice options={['urgent', 'high', 'medium', 'low']} value={priority} onChange={setPriority} />
    <Choice options={['Needs me', 'Can be delegated']} value={needsYou ? 'Needs me' : 'Can be delegated'} onChange={v => setNeedsYou(v === 'Needs me')} />
    <Row><Btn label="Add task" disabled={!state || !title.trim() || tasks.length >= 100} onPress={() => {
      const task = { id: 't' + Date.now().toString(36), title: title.trim().slice(0, 120), priority, needs_you: needsYou, done: false };
      setTitle(''); void save([...tasks, task], 'Task added.');
    }} /></Row>
    <Notice text={notice} />
  </View>;
}

type Entry = { id: string; date: string; kind: string; category: string; amount_cents: number; note: string };
type Summary = { month: string; income_cents: number; expense_cents: number; net_cents: number; expenses_by_category: { category: string; amount_cents: number }[] };
export function FinanceTool() {
  const work = useWork();
  const [month, setMonth] = useState(localToday().slice(0, 7)), [data, setData] = useState<{ summary: Summary; entries: Entry[] } | null>(null);
  const [form, setForm] = useState({ date: localToday(), kind: 'expense', category: '', amount: '', note: '' }), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async (m: string) => { try { setData(await work('/finance?month=' + m)); } catch (e) { setNotice((e as Error).message); } }, [work]);
  useEffect(() => { void load(month); }, [load, month]);
  const step = (by: number) => { const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + by, 1); setMonth(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); };
  async function add() {
    const cents = parseCadToCents(form.amount);
    if (!isIsoDay(form.date) || cents === null) { setNotice('Enter a date like 2026-12-07 and an amount like 1,234.56.'); return; }
    setBusy(true); setNotice('');
    try { await work('/finance', { method: 'POST', body: JSON.stringify({ date: form.date, kind: form.kind, category: form.category, amount_cents: cents, note: form.note }) });
      setForm({ ...form, category: '', amount: '', note: '' }); setNotice('Entry added.'); if (form.date.startsWith(month)) await load(month); else setMonth(form.date.slice(0, 7)); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  const s = data?.summary;
  return <View style={{ gap: 14 }}>
    <Row><Btn label="Earlier month" onPress={() => step(-1)} /><Btn label="Later month" onPress={() => step(1)} /></Row>
    <Head>{month} · Canadian dollars</Head>
    {s && <Card>
      <Text testID="finance-income" style={{ color: ink, fontSize: 16 }}>Income {formatCad(s.income_cents)}</Text>
      <Text testID="finance-expenses" style={{ color: ink, fontSize: 16 }}>Expenses {formatCad(s.expense_cents)}</Text>
      <Text testID="finance-net" style={{ color: gold, fontSize: 18, fontWeight: '700' }}>Net {formatCad(s.net_cents)}</Text>
      {s.expenses_by_category.map(c => <Note key={c.category}>{c.category}: {formatCad(c.amount_cents)}</Note>)}
    </Card>}
    {data?.entries.map(entry => <Card key={entry.id}>
      <Text style={{ color: ink }}>{entry.date} · {entry.kind === 'income' ? 'Income' : 'Expense'} · {entry.category} · {formatCad(entry.amount_cents)}</Text>
      {!!entry.note && <Note>{entry.note}</Note>}
      <Row><Btn label="Remove" hint={'Remove ' + entry.category + ' ' + formatCad(entry.amount_cents)} tone={soft} disabled={busy} onPress={() => { setBusy(true); void work('/finance/' + entry.id, { method: 'DELETE' }).then(() => { setNotice('Entry removed.'); return load(month); }).catch(e => setNotice((e as Error).message)).finally(() => setBusy(false)); }} /></Row>
    </Card>)}
    {data && !data.entries.length && <Note>No entries in this month.</Note>}
    <Head>Add an entry</Head>
    <Choice options={['expense', 'income']} value={form.kind} onChange={kind => setForm({ ...form, kind })} />
    <Row><Field label="Date (YYYY-MM-DD)" value={form.date} onChange={date => setForm({ ...form, date })} /><Field label="Amount (CAD)" value={form.amount} onChange={amount => setForm({ ...form, amount })} placeholder="0.00" keyboard="decimal-pad" /></Row>
    <Row><Field label="Category" value={form.category} onChange={category => setForm({ ...form, category })} placeholder="Salary, Software, Travel" /><Field label="Note" value={form.note} onChange={note => setForm({ ...form, note })} /></Row>
    <Row><Btn label="Add entry" disabled={busy} onPress={() => { void add(); }} /></Row>
    <Notice text={notice} />
    <Note>These are your own entries. No bank, payroll or accounting system is connected.</Note>
  </View>;
}

export async function pickFile(): Promise<{ name: string; part: Blob } | null> {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, base64: false });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  // The browser hands over the File itself; on iPhone React Native uploads from the picked file's uri.
  const part = Platform.OS === 'web' && asset.file ? asset.file : ({ uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream' } as unknown as Blob);
  return { name: asset.name, part };
}

type Doc = { id: string; name: string; type: string; size: number; uploaded_at: string };
export const sizeLabel = (bytes: number) => bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
export function DocumentsTool() {
  const work = useWork(); const { api, token } = useAuth();
  const [data, setData] = useState<{ documents: Doc[]; total_bytes: number; limits: { types: string[] } } | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setData(await work('/documents')); } catch (e) { setNotice((e as Error).message); } }, [work]);
  useEffect(() => { void load(); }, [load]);
  async function add() {
    setNotice('');
    try {
      const file = await pickFile(); if (!file) return;
      setBusy(true); const form = new FormData(); form.append('file', file.part, file.name);
      await work('/documents', { method: 'POST', body: form }, 'The file could not be saved.'); setNotice(file.name + ' saved.'); await load();
    } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  async function download(doc: Doc) {
    setBusy(true); setNotice('');
    try {
      const path = '/api/work/documents/' + doc.id + '/download';
      if (Platform.OS === 'web') {
        const response = await api(path); if (!response.ok) throw new Error('The file could not be downloaded.');
        const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
        link.href = url; link.download = doc.name; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      } else {
        const FileSystem = await import('expo-file-system/legacy'), Sharing = await import('expo-sharing');
        const saved = await FileSystem.downloadAsync(backendUrl(path), FileSystem.cacheDirectory + doc.name.replace(/[^\w.\- ]+/g, '_'), { headers: token ? { Authorization: 'Bearer ' + token } : {} });
        if (saved.status !== 200) throw new Error('The file could not be downloaded.');
        await Sharing.shareAsync(saved.uri);
      }
      setNotice(doc.name + ' downloaded.');
    } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  return <View style={{ gap: 14 }}>
    <Text testID="documents-count" style={{ color: gold, fontSize: 17 }}>{data ? data.documents.length + (data.documents.length === 1 ? ' file · ' : ' files · ') + sizeLabel(data.total_bytes) : 'Loading files…'}</Text>
    <Row><Btn label="Add a file" disabled={busy} onPress={() => { void add(); }} /></Row>
    <Note>Up to 5 MB each: {(data?.limits.types ?? []).join(', ')}. Files stay on your STAAR account and are only ever downloaded, never opened by the Hub.</Note>
    {data?.documents.map(doc => <Card key={doc.id}>
      <Text style={{ color: ink, fontSize: 16 }}>{doc.name}</Text>
      <Note>{sizeLabel(doc.size)} · added {new Date(doc.uploaded_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Note>
      <Row><Btn label="Download" hint={'Download ' + doc.name} disabled={busy} onPress={() => { void download(doc); }} />
        <Btn label="Remove" hint={'Remove ' + doc.name} tone={soft} disabled={busy} onPress={() => { setBusy(true); void work('/documents/' + doc.id, { method: 'DELETE' }).then(() => { setNotice(doc.name + ' removed.'); return load(); }).catch(e => setNotice((e as Error).message)).finally(() => setBusy(false)); }} /></Row>
    </Card>)}
    <Notice text={notice} />
  </View>;
}

type Preview = { file: string; found: number; shifts: Shift[]; skipped: { all_day: number; no_end: number; unreadable: number }; recurring_first_occurrence_only: number; truncated: boolean };
export function ImportTool({ onOpen }: { onOpen: (tool: WorkToolId) => void }) {
  const work = useWork();
  const [preview, setPreview] = useState<Preview | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function choose() {
    setNotice(''); setPreview(null);
    try {
      const file = await pickFile(); if (!file) return;
      setBusy(true); const form = new FormData(); form.append('file', file.part, file.name);
      setPreview(await work('/import/preview?tz=' + encodeURIComponent(zoneName()), { method: 'POST', body: form }, 'That file could not be read.'));
    } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  const fresh = preview?.shifts.filter(s => !s.already_in_schedule) ?? [];
  async function commit() {
    setBusy(true);
    try {
      const result = await work('/import/commit', { method: 'POST', body: JSON.stringify({ shifts: fresh.map(({ date, start, end, title, location }) => ({ date, start, end, title, location, notes: '' })) }) });
      setNotice(result.added + (result.added === 1 ? ' shift added to your schedule.' : ' shifts added to your schedule.')); setPreview(null);
    } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  const skipped = preview ? preview.skipped.all_day + preview.skipped.no_end + preview.skipped.unreadable : 0;
  return <View style={{ gap: 14 }}>
    <Note>Choose a calendar export (.ics) or a spreadsheet export (.csv with date, start and end columns). You see what was found first. Nothing is added until you confirm.</Note>
    <Row><Btn label="Choose a schedule file" disabled={busy} onPress={() => { void choose(); }} /></Row>
    {preview && <>
      <Head>{preview.file}</Head>
      <Text testID="import-found" style={{ color: gold, fontSize: 17 }}>{preview.found} found · {fresh.length} new · {preview.found - fresh.length} already in your schedule</Text>
      {skipped > 0 && <Note>Left out: {preview.skipped.all_day} all-day, {preview.skipped.no_end} without an end time, {preview.skipped.unreadable} unreadable.</Note>}
      {preview.recurring_first_occurrence_only > 0 && <Note>{preview.recurring_first_occurrence_only} repeating {preview.recurring_first_occurrence_only === 1 ? 'event' : 'events'}: only the first date is brought in.</Note>}
      {preview.shifts.map((shift, index) => <Card key={index}><Text style={{ color: ink }}>{dayLabel(shift.date)} · {shift.start}–{shift.end} · {shift.title}</Text>
        <Note>{formatHours(shift.minutes)}{shift.location ? ' · ' + shift.location : ''}{shift.already_in_schedule ? ' · already in your schedule' : ''}</Note></Card>)}
      <Row><Btn label={'Add ' + fresh.length + (fresh.length === 1 ? ' new shift' : ' new shifts')} disabled={busy || !fresh.length} onPress={() => { void commit(); }} /></Row>
    </>}
    <Notice text={notice} />
    <Row><Btn label="Open Schedule & Shifts" tone={soft} onPress={() => onOpen('schedule')} /></Row>
  </View>;
}

export function EmployerTool({ onOpen, setup = false }: { onOpen: (tool: WorkToolId) => void; setup?: boolean }) {
  const work = useWork();
  const empty = { employer: '', title: '', employment_type: 'employee', start_date: '', pay_period: 'biweekly', hr_contact_name: '', hr_contact_email: '', hr_portal_url: '' };
  const [form, setForm] = useState(empty), [saved, setSaved] = useState<typeof empty | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [hrNote, setHrNote] = useState('');
  useEffect(() => { void work('/employment').then(data => { setHrNote(data.note); if (data.profile) { const profile = { ...empty, ...data.profile }; setForm(profile); setSaved(profile); } }).catch(e => setNotice((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work]);
  const set = (key: keyof typeof empty) => (value: string) => setForm({ ...form, [key]: value });
  async function save() {
    setBusy(true); setNotice('');
    try { const data = await work('/employment', { method: 'PUT', body: JSON.stringify(form) }, 'Your job details could not be saved.'); setSaved({ ...empty, ...data.profile }); setNotice('Job details saved.'); }
    catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  }
  return <View style={{ gap: 14 }}>
    {saved?.employer ? <Text testID="employer-saved" style={{ color: gold, fontSize: 17 }}>{saved.title || 'Role'} at {saved.employer}</Text> : <Note>Add your job so STAAR Work can organize around it.</Note>}
    <Row><Field label="Employer" value={form.employer} onChange={set('employer')} /><Field label="Your role" value={form.title} onChange={set('title')} /></Row>
    <Choice options={['employee', 'contractor', 'self-employed', 'other']} value={form.employment_type} onChange={set('employment_type')} />
    <Row><Field label="Start date (YYYY-MM-DD)" value={form.start_date} onChange={set('start_date')} /></Row>
    <Text style={{ color: soft, fontSize: 12 }}>Pay period</Text>
    <Choice options={['weekly', 'biweekly', 'semimonthly', 'monthly', 'other']} value={form.pay_period} onChange={set('pay_period')} />
    <Head>HR contact</Head>
    <Row><Field label="HR contact name" value={form.hr_contact_name} onChange={set('hr_contact_name')} /><Field label="HR contact email" value={form.hr_contact_email} onChange={set('hr_contact_email')} keyboard="email-address" /></Row>
    <Row><Field label="HR portal link (https://…)" value={form.hr_portal_url} onChange={set('hr_portal_url')} wide keyboard="url" /></Row>
    <Row><Btn label="Save job details" disabled={busy} onPress={() => { void save(); }} />
      {!!saved?.hr_portal_url && <Btn label="Open HR portal" tone={soft} onPress={() => { void Linking.openURL(saved.hr_portal_url).then(() => setNotice('Opened your HR portal. Its account and data are not linked to STAAR Hub.')).catch(() => setNotice('The HR portal could not open.')); }} />}
      {setup && <Btn label="Next: add your shifts" tone={soft} onPress={() => onOpen('schedule')} />}</Row>
    <Notice text={notice} />
    <Note>HR system: not connected. {hrNote}</Note>
  </View>;
}

type Brief = { id: string; agent: string; headline: string; lines: string[]; prompt: string };
export function WorkforceTool() {
  const work = useWork(); const router = useRouter();
  const [briefs, setBriefs] = useState<Brief[] | null>(null), [notice, setNotice] = useState('');
  useEffect(() => { void work('/workforce?tz=' + encodeURIComponent(zoneName())).then(data => setBriefs(data.briefings)).catch(e => setNotice((e as Error).message)); }, [work]);
  return <View style={{ gap: 14 }}>
    <Note>Each agent reads only your own STAAR Work records and reports what is there. These briefings are computed, not AI-written. Opening one with the Guardian puts it in the message box for you to send.</Note>
    {!briefs && !notice && <Note>Preparing briefings…</Note>}
    {briefs?.map(brief => <Card key={brief.id}>
      <Text style={{ color: gold, fontSize: 12, letterSpacing: 1.5 }}>{brief.agent.toUpperCase()}</Text>
      <Text testID={'brief-' + brief.id} style={{ color: ink, fontSize: 17, fontWeight: '700' }}>{brief.headline}</Text>
      {brief.lines.map((text, index) => <Note key={index}>{text}</Note>)}
      <Row><Btn label="Discuss with Guardian" hint={'Discuss ' + brief.agent + ' briefing with Guardian'} onPress={() => router.push({ pathname: '/chat', params: { portal: 'work', draft: brief.prompt } } as never)} /></Row>
    </Card>)}
    <Row><Btn label="Guardian missions" tone={soft} onPress={() => router.push('/guardian-missions' as never)} /></Row>
    <Notice text={notice} />
  </View>;
}
