"""B264 adversarial checks on recovered B263 source. Mock transport and isolated store only."""
import asyncio
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import httpx
import pytest

from residence_devices import Executor, SimulatedAdapter, claim_approval, live_binding_authorized, matches
from residence_scheduler import classify_results, occurrences, run_due
from residence_test_store import Collection
from test_residence_smart_home import A, B, make, device
from test_residence_modules import NAMES


class RacingCollection(Collection):
    """Force both workers to observe the same pre-claim read."""
    def __init__(self, match_key):
        super().__init__()
        self.match_key = match_key
        self.reads = 0
        self.barrier = asyncio.Event()

    async def find_one(self, query, projection=None):
        snapshot = await super().find_one(query, projection)
        if self.match_key in query and self.reads < 2:
            self.reads += 1
            if self.reads == 2:
                self.barrier.set()
            await asyncio.wait_for(self.barrier.wait(), 2)
        return snapshot


class CountingSimulator(SimulatedAdapter):
    def __init__(self, db):
        super().__init__(db)
        self.sends = 0

    async def send(self, device, change):
        self.sends += 1
        await asyncio.sleep(0.001)
        return await super().send(device, change)


def store():
    return SimpleNamespace(**{name: Collection() for name in NAMES})


def sample(kind='light'):
    return {'id': 'device-1', 'name': 'Test device', 'user_id': 'alice', 'kind': kind,
            'settings': {'locked': True} if kind == 'lock' else {'on': False},
            'platform': 'simulated', 'external_id': 'sim-1', 'binding_version': 'v1'}


def test_concurrent_idempotent_requests_dispatch_once(monkeypatch):
    monkeypatch.setenv('RESIDENCE_SIMULATION', '1')
    async def run():
        db = store()
        db.residence_commands = RacingCollection('request_id')
        d = sample()
        await db.residence_devices.insert_one(d)
        adapter = CountingSimulator(db)
        workers = [Executor(db, {'simulated': adapter}) for _ in range(2)]
        a, b = await asyncio.gather(*(e.execute('alice', d, {'on': True}, actor='test', request_id='same') for e in workers))
        assert a['id'] == b['id']
        assert sum(bool(r.get('duplicate')) for r in (a, b)) == 1
        assert adapter.sends == len(db.residence_commands.docs) == 1
    asyncio.run(run())


def test_concurrent_security_approval_can_only_be_consumed_once(monkeypatch):
    monkeypatch.setenv('RESIDENCE_SIMULATION', '1')
    async def run():
        db = store()
        db.residence_approvals = RacingCollection('id')
        d = sample('lock')
        await db.residence_devices.insert_one(d)
        adapter = CountingSimulator(db)
        workers = [Executor(db, {'simulated': adapter}) for _ in range(2)]
        pending = await workers[0].execute('alice', d, {'locked': False}, actor='test', approved=True)
        assert pending['status'] == 'awaiting_approval' and adapter.sends == 0
        approval = db.residence_approvals.docs[0]
        results = await asyncio.gather(*(e.approve('alice', approval['id'], approval['phrase']) for e in workers), return_exceptions=True)
        assert sum(isinstance(r, PermissionError) for r in results) == 1
        assert sum(isinstance(r, dict) and r['status'] == 'confirmed' for r in results) == 1
        assert adapter.sends == 1
    asyncio.run(run())


def test_approval_and_denial_are_mutually_exclusive():
    async def run():
        db = store()
        row = {'id': 'a', 'user_id': 'alice', 'used': False, 'expires_at': datetime.now(timezone.utc).timestamp() + 60}
        await db.residence_approvals.insert_one(row)
        results = await asyncio.gather(claim_approval(db, 'alice', row), claim_approval(db, 'alice', row, deny=True), return_exceptions=True)
        assert results.count(None) == 1 and sum(isinstance(r, PermissionError) for r in results) == 1
        assert db.residence_approvals.docs[0]['used'] is True
    asyncio.run(run())


def test_empty_lock_command_is_rejected(monkeypatch):
    c, db, calls, _ = make(monkeypatch)
    door = device(c, 'lock', 'Door')
    assert c.patch(f"/api/residence/devices/{door['id']}", json={'settings': {}}, headers=A).status_code == 422
    assert not db.residence_commands.docs and not calls.requests


def test_idempotency_key_cannot_be_reused_for_different_payload(monkeypatch):
    c, db, _, _ = make(monkeypatch)
    lamp = device(c, 'light', 'Lamp')
    url = f"/api/residence/devices/{lamp['id']}"
    headers = {**A, 'Idempotency-Key': 'same-tap'}
    assert c.patch(url, json={'settings': {'on': True}}, headers=headers).status_code == 200
    assert c.patch(url, json={'settings': {'on': False}}, headers=headers).status_code == 409
    assert len(db.residence_commands.docs) == 1


def test_relink_invalidates_approval_even_for_same_external_id(monkeypatch):
    c, _, calls, _ = make(monkeypatch)
    d = device(c, 'lock', 'Door')
    url = f"/api/residence/devices/{d['id']}"
    c.patch(url, json={'settings': {'locked': False}}, headers=A)
    approval = c.get('/api/residence/approvals', headers=A).json()['approvals'][0]
    assert c.patch(url + '/link', json={'platform': 'simulated'}, headers=A).status_code == 200
    r = c.post(f"/api/residence/approvals/{approval['id']}/approve", json={'phrase': approval['phrase']}, headers=A)
    assert r.status_code == 403 and 'binding changed' in r.json()['detail']
    assert c.get('/api/residence/devices', headers=A).json()['devices'][0]['desired']['locked'] is True
    assert not calls.requests


def test_sensitive_command_timeout_is_not_retried(monkeypatch):
    c, _, calls, _ = make(monkeypatch, timeout=0.02)
    d = device(c, 'lock', 'Door')
    c.post(f"/api/residence/simulator/{d['id']}", json={'hang': True}, headers=A)
    c.patch(f"/api/residence/devices/{d['id']}", json={'settings': {'locked': False}}, headers=A)
    approval = c.get('/api/residence/approvals', headers=A).json()['approvals'][0]
    result = c.post(f"/api/residence/approvals/{approval['id']}/approve", json={'phrase': approval['phrase']}, headers=A).json()
    assert result['status'] == 'timed_out' and result['attempts'] == 1
    assert not calls.requests


def test_shared_vendor_credentials_cannot_reach_other_accounts(monkeypatch):
    c, _, calls, _ = make(monkeypatch, simulation=False)
    alice = device(c, 'lock', 'Alice door', link=None)
    bob = device(c, 'lock', 'Bob record', headers=B, link=None)
    for d, headers in ((alice, A), (bob, B)):
        assert c.patch(f"/api/residence/devices/{d['id']}/link", json={'platform': 'ttlock', 'external_id': '77001'}, headers=headers).status_code == 200
    monkeypatch.setenv('TTLOCK_CLIENT_ID', 'test-id')
    monkeypatch.setenv('TTLOCK_ACCESS_TOKEN', 'test-token')
    monkeypatch.setenv('RESIDENCE_LIVE_DEVICES', '1')
    monkeypatch.setenv('RESIDENCE_LIVE_DEVICE_BINDINGS', json.dumps([{'user_id': 'alice', 'kind': 'lock', 'platform': 'ttlock', 'external_id': '77001'}]))
    bob_url = f"/api/residence/devices/{bob['id']}"
    result = c.patch(bob_url, json={'settings': {'locked': True}}, headers=B).json()
    assert result['receipt']['status'] == 'not_sent' and result['connection'] == 'not_connected'
    assert c.get(bob_url + '/access', headers=B).status_code == 403
    assert c.post('/api/residence/reconcile', headers=B).json()['devices'][0]['status'] == 'not_connected'
    assert c.patch(bob_url + '/link', json={'platform': 'ttlock', 'external_id': '77001'}, headers=B).status_code == 403
    assert not calls.requests


def test_malformed_or_absent_grant_is_fail_closed(monkeypatch):
    d = {'user_id': 'alice', 'kind': 'lock', 'platform': 'ttlock', 'external_id': '77001'}
    for value in ('', 'null', '{}', 'not json', '[{}]'):
        monkeypatch.setenv('RESIDENCE_LIVE_DEVICE_BINDINGS', value)
        assert live_binding_authorized(d) is False


def test_reported_state_requires_real_typed_keys_and_freshness(monkeypatch):
    assert not matches({}, {})
    assert not matches({'on': True}, {'on': 1})
    assert not matches({'on': False}, {})
    c, db, _, _ = make(monkeypatch)
    lamp = device(c, 'light', 'Lamp')
    c.patch(f"/api/residence/devices/{lamp['id']}", json={'settings': {'on': True}}, headers=A)
    row = db.residence_devices.docs[0]
    row['reported_at'] = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    view = c.get('/api/residence/devices', headers=A).json()['devices'][0]
    assert not view['reported_fresh'] and not view['simulated_state_confirmed'] and not view['applied_to_device']


def test_scene_failure_cannot_count_as_applied(monkeypatch):
    c, _, _, _ = make(monkeypatch)
    lamp = device(c, 'light', 'Lamp')
    plug = device(c, 'plug', 'Plug')
    scene = c.post('/api/residence/scenes', json={'name': 'Evening', 'actions': [{'device_id': lamp['id'], 'settings': {'on': True}}, {'device_id': plug['id'], 'settings': {'on': True}}]}, headers=A).json()
    c.delete(f"/api/residence/devices/{plug['id']}", headers=A)
    r = c.post(f"/api/residence/scenes/{scene['id']}/run", headers=A).json()
    assert r['status'] == 'incomplete' and not r['applied_to_devices']
    assert [x['status'] for x in r['results']] == ['confirmed', 'failed']
    assert r['results'][0]['simulated'] is True
    scene = c.get('/api/residence/scenes', headers=A).json()['scenes'][0]
    assert not scene.get('last_run') and scene['last_run_status'] == 'incomplete'


@pytest.mark.parametrize('results,status', [
    ([{'ok': True, 'status': 'confirmed', 'simulated': True}], 'ran_simulated'),
    ([{'ok': True, 'status': 'confirmed'}, {'ok': False, 'status': 'failed'}], 'incomplete'),
    ([{'ok': True, 'status': 'not_sent'}], 'incomplete'),
    ([{'ok': True, 'status': 'recorded'}], 'recorded_only'),
    ([{'ok': True, 'status': 'awaiting_approval'}], 'needs_approval'),
    ([{'ok': True, 'status': 'confirmed'}, {'ok': True, 'status': 'recorded'}], 'partially_confirmed'),
    ([], 'incomplete'),
])
def test_scene_outcome_classification(results, status):
    assert classify_results(results) == status


def test_concurrent_scheduler_workers_claim_once():
    async def run():
        db = store()
        db.residence_scene_runs = RacingCollection('run_key')
        await db.residence_scenes.insert_one({'id':'scene-1','user_id':'alice','name':'Morning','time':'07:30','days':['mon']})
        await db.residence_scheduler_state.insert_one({'id':'residence','last_tick':'2026-12-07T12:29:00+00:00'})
        calls = []
        async def scene(*args):
            calls.append(args)
            await asyncio.sleep(0.001)
            return [{'ok':False,'status':'failed'}]
        now = datetime(2026,12,7,12,31,tzinfo=timezone.utc)
        outcomes = await asyncio.gather(run_due(db, scene, now), run_due(db, scene, now))
        assert len(calls) == len(db.residence_scene_runs.docs) == 1
        assert sum(map(len,outcomes)) == 1 and db.residence_scene_runs.docs[0]['status'] == 'incomplete'
    asyncio.run(run())


def test_scheduler_does_not_swallow_storage_failures():
    class Broken(Collection):
        async def insert_one(self, doc):
            raise OSError('database unavailable')
    async def run():
        db = store()
        db.residence_scene_runs = Broken()
        await db.residence_scenes.insert_one({'id':'scene-1','user_id':'alice','name':'Morning','time':'07:30','days':['mon']})
        await db.residence_scheduler_state.insert_one({'id':'residence','last_tick':'2026-12-07T12:29:00+00:00'})
        async def scene(*args):
            pytest.fail('must not dispatch without a durable claim')
        with pytest.raises(OSError):
            await run_due(db, scene, datetime(2026,12,7,12,31,tzinfo=timezone.utc))
        assert db.residence_scheduler_state.docs[0]['last_tick'] == '2026-12-07T12:29:00+00:00'
    asyncio.run(run())


def test_dst_overlap_is_scheduled_only_once():
    tz = ZoneInfo('America/Toronto')
    values = occurrences({'time':'01:30','days':[]}, tz, datetime(2027,11,7,4,tzinfo=timezone.utc), datetime(2027,11,7,8,tzinfo=timezone.utc))
    assert len(values) == 1 and values[0].fold == 0
    assert values[0].astimezone(timezone.utc).hour == 5


def test_residence_summary_does_not_assert_physical_security(monkeypatch):
    c, _, _, _ = make(monkeypatch)
    device(c, 'lock', 'Door')
    c.post('/api/residence/security/mode', json={'mode':'home'}, headers=A)
    s = c.get('/api/residence/status', headers=A).json()
    assert s['state_basis'] == 'desired_records' and s['physical_security_verified'] is False
