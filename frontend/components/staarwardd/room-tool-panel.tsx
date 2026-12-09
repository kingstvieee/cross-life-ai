import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '@/src/auth';
import { Btn, Card, Choice, Field, Head, Note, Notice, Row } from '@/components/staarwardd/work-modules';
import { toolBody, type RoomTool } from '@/lib/staarwardd/room-tools';

const show = (v: unknown, depth = 0): string => Array.isArray(v) ? v.map(x => (typeof x === 'object' ? '• ' + show(x, depth + 1) : '• ' + String(x))).join('\n')
  : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k.replace(/_/g, ' ')}: ${typeof x === 'object' ? '\n' + show(x, depth + 1) : String(x)}`).join(depth ? ', ' : '\n') : String(v);

/** Runs one tool on the server and shows the computed outcome. Inputs are validated server-side; nothing is sent to anyone. */
export function RoomToolPanel({ world, tool, preset }: { world: string; tool: RoomTool; preset?: Record<string, unknown> }) {
  const { api } = useAuth();
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(preset ?? {}).map(([k, x]) => [k, String(x)]))), [out, setOut] = useState<unknown>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setMsg(''); setOut(null);
    try {
      const r = await api(`/api/room-specialists/${world}/${tool.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toolBody(tool, v)) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : 'Check the fields and try again.');
      setOut(j.outcome);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  // Guardian runs the same tool through its own gate: the room must be allowed, and this tap is the approval. The receipt is re-read from storage.
  const viaGuardian = async () => {
    setBusy(true); setMsg(''); setOut(null);
    try {
      const r = await api('/api/guardian/orchestrate/execute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool_ref: `${world}/${tool.id}`, inputs: toolBody(tool, v), approved: true }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403) throw new Error('Guardian is not allowed to run tools in this room yet. Tap "Allow Guardian in this room" above, then try again.');
      if (!r.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : 'Check the fields and try again.');
      setOut(j.outcome); setMsg(`${j.message} Receipt ${String(j.receipt_id).slice(0, 8)}.`);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return <Card>
    <Head>{tool.name}</Head><Note>{tool.detail}</Note>
    {tool.fields.map(f => f.kind === 'choice' || f.kind === 'flag'
      ? <View key={f.key} style={{ gap: 4 }}>{tool.typed ? <Text style={{ color: '#C5CEDB', fontWeight: '600' }}>{f.label}</Text> : null}<Choice options={f.kind === 'flag' ? ['no', 'yes'] : f.options ?? []} value={v[f.key] ?? (f.kind === 'flag' ? 'no' : '')} onChange={x => setV({ ...v, [f.key]: x })} /></View>
      : <Field key={f.key} label={f.label} value={v[f.key] ?? ''} onChange={x => setV({ ...v, [f.key]: x })} wide={f.kind === 'lines' || f.kind === 'text'} placeholder={f.kind === 'datetime' ? 'YYYY-MM-DDTHH:MM' : undefined} />)}
    <Row><Btn label={busy ? 'Working…' : 'Run'} disabled={busy} onPress={run} /><Btn label="Approve and run with Guardian" disabled={busy} onPress={viaGuardian} /></Row>
    <Notice text={msg} />
    {out !== null ? <Text testID="room-tool-outcome" selectable style={{ color: '#F1F4F8', lineHeight: 22 }}>{show(out)}</Text> : null}
  </Card>;
}
