import { useState } from 'react';
import { Text } from 'react-native';
import { useAuth } from '@/src/auth';
import { Btn, Card, Field, Head, Note, Notice, Row } from '@/components/staarwardd/work-modules';

type Plan = { id: string; plan: { kind: string; tool_ref?: string; needs?: string[]; message?: string; how?: string } };

/** Guardian in the room: say what you want, see which tool it picked, approve, and get the verified result. */
export function GuardianToolBar({ world, onPick }: { world: string; onPick: (toolId: string) => void }) {
  const { api } = useAuth();
  const [text, setText] = useState(''), [plan, setPlan] = useState<Plan | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const post = async (path: string, body: unknown) => {
    const r = await api('/api/guardian/orchestrate' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : 'Guardian could not do that.'); return j;
  };
  const ask = async () => { setBusy(true); setMsg(''); try { const p: Plan = await post('/plan', { text, world }); setPlan(p);
    if (p.plan.kind === 'tool' && p.plan.tool_ref) onPick(p.plan.tool_ref.split('/')[1]);
    setMsg(p.plan.kind === 'tool' ? `I would use ${p.plan.tool_ref!.split('/')[1].replace(/_/g, ' ')}. It needs: ${(p.plan.needs ?? []).join(', ') || 'nothing more'}. Fill it in below and run it.` : p.plan.message ?? p.plan.how ?? ''); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  const allow = async () => { setBusy(true); try { await post('/grants', { world, granted: true }); setMsg('Guardian is allowed to run tools in this room until you turn it off.'); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  return <Card>
    <Head>Ask Guardian</Head><Note>Guardian picks the tool, never your answers. Guardian runs tools through its own approved endpoint only after you allow this room (here it finds the tool for you). It never unlocks or disarms anything.</Note>
    <Field label="What do you want?" value={text} onChange={setText} wide />
    <Row><Btn label="Find the tool" disabled={busy || !text.trim()} onPress={ask} /><Btn label="Allow Guardian in this room" disabled={busy} onPress={allow} /></Row>
    <Notice text={msg} />{plan ? <Text style={{ color: '#9AA6B8' }}>Plan recorded: {plan.id.slice(0, 8)}</Text> : null}
  </Card>;
}
