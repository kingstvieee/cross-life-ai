from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from guardian_server_integration import install_guardian_core
from test_guardian_server_integration import FakeDB


def test_account_scoped_api_lifecycle():
    db = FakeDB()
    async def authenticate(header):
        if header not in ('Bearer owner', 'Bearer other'):
            raise HTTPException(401, 'invalid_session')
        return {'user_id': header.split()[1], 'portals_enabled': ['work']}
    app = FastAPI()
    install_guardian_core(app, db=db, get_current_user=authenticate)
    client = TestClient(app)
    root = '/api/guardian/life-map'
    headers = {'Authorization': 'Bearer owner'}
    assert client.get(root + '/records?portal=work').status_code == 401
    args = {'fact_id': 'meeting', 'portal': 'work', 'text': 'meeting Tuesday', 'source_id': 'user-note', 'source_span': 'meeting Tuesday'}
    assert client.put(root + '/records', headers=headers, json=args).status_code == 200
    assert client.get(root + '/records?portal=home&query=meeting', headers=headers).status_code == 403
    assert client.get(root + '/records?portal=work&query=meeting', headers={'Authorization': 'Bearer other'}).json() == {'records': []}
    args.update(text='meeting Friday', expected_revision=1)
    assert client.put(root + '/records', headers=headers, json=args).json()['revision'] == 2
    assert client.get(root + '/records?portal=work&query=Tuesday', headers=headers).json() == {'records': []}
    assert client.delete(root + '/records/meeting', headers=headers).json()['deleted']
    assert client.get(root + '/records?portal=work&query=meeting', headers=headers).json() == {'records': []}
    assert client.get(root + '/poppy/discovery?host=example.com', headers=headers).status_code == 400
    # Default consent is off: requesting a notification never enables it.
    assert client.post(root + '/notifications', headers=headers, json={'kind': 'greetings'}).json()['queued'] is False


def test_life_map_pages_are_bounded_account_scoped_and_revision_checked():
    db = FakeDB()

    async def authenticate(header):
        if header not in ('Bearer owner', 'Bearer other', 'Bearer guest'):
            raise HTTPException(401, 'invalid_session')
        return {'user_id': header.split()[1], 'is_demo': header == 'Bearer guest', 'portals_enabled': ['work']}

    app = FastAPI()
    install_guardian_core(app, db=db, get_current_user=authenticate)
    client = TestClient(app)
    route = '/api/guardian/life-map/records'
    owner = {'Authorization': 'Bearer owner'}
    record = {'portal': 'work', 'text': 'Weekly plan', 'source_id': 'note', 'source_span': 'Weekly plan'}

    for index in range(51):
        assert client.put(route, headers=owner, json={**record, 'fact_id': f'note-{index:02}'}).status_code == 200

    first = client.get(route, headers=owner, params={'portal': 'work', 'offset': 0})
    assert first.headers['cache-control'] == 'private, no-store'
    page = first.json()
    assert len(page['records']) == 50
    assert page['nextOffset'] == 50
    continuation = {'portal': 'work', 'offset': 50, 'memory_version': page['memoryVersion']}
    last = client.get(route, headers=owner, params=continuation).json()
    assert [note['factId'] for note in last['records']] == ['note-50']
    assert last['nextOffset'] is None
    assert client.get(route, headers=owner, params={'portal': 'work', 'offset': 50}).status_code == 422
    assert client.get(route, headers={'Authorization': 'Bearer guest'}, params=continuation).status_code == 403
    assert client.get(route, headers={'Authorization': 'Bearer other'}, params=continuation).status_code == 409
    assert client.get(route, headers=owner, params={**continuation, 'portal': 'home'}).status_code == 403

    assert client.delete(route + '/note-00', headers=owner).status_code == 200
    stale = client.get(route, headers=owner, params=continuation)
    assert stale.status_code == 409
    assert stale.json() == {'detail': 'memory_page_changed'}
    refreshed = client.get(route, headers=owner, params={'portal': 'work', 'offset': 0}).json()
    assert refreshed['records'][0]['factId'] == 'note-01'
    assert refreshed['nextOffset'] is None


def test_overview_and_receipt_do_not_claim_provider_execution():
    import asyncio
    from guardian_life_map import LifeMapStore
    db = FakeDB()
    async def authenticate(header):
        if header not in ('Bearer owner', 'Bearer other'):
            raise HTTPException(401, 'invalid_session')
        return {'user_id':header.split()[1], 'portals_enabled':['work']}
    app = FastAPI()
    install_guardian_core(app, db=db, get_current_user=authenticate)
    client = TestClient(app)
    root = '/api/guardian/life-map'
    headers = {'Authorization':'Bearer owner'}
    overview = client.get(root + '/overview', headers=headers)
    assert overview.status_code == 200
    assert overview.json()['consent'].get('greetings') is False
    store = LifeMapStore(db.guardian_life_map)
    event = asyncio.run(store.enqueue('owner', key='check-in:receipt', kind='checkIns', decision={'allowed':True}))['event']
    key = event['key']
    assert client.post(root + '/notifications/' + key + '/claim', headers={'Authorization':'Bearer other'}).status_code == 404
    assert client.post(root + '/notifications/' + key + '/claim', headers=headers).json()['claimed'] is False
    grant = asyncio.run(store.claim_notification('owner', key, {'allowed':True}))
    duplicate = client.post(root + '/notifications', headers=headers, json={'kind': 'checkIns', 'event_id': 'receipt'}).json()
    assert duplicate['reason'] == 'duplicate'
    assert 'deliveryTokenHash' not in duplicate['event']
    response = client.post(root + '/notifications/' + key + '/receipt', headers=headers, json={'token':grant['token'], 'outcome':'played'})
    assert response.json() == {'state':'played', 'evidence':'client-playback-report'}
    inbox = client.get(root + '/notifications', headers=headers).json()
    assert 'deliveryTokenHash' not in inbox['events'][0]
    replay = client.post(root + '/notifications/' + key + '/receipt', headers=headers, json={'token':grant['token'], 'outcome':'played'})
    assert replay.json() == response.json()
    assert client.get(root + '/notifications', headers=headers).json() == inbox


def test_relationship_notes_surface_is_private_and_respects_revoked_portal_access():
    db = FakeDB()
    relationships_open = True

    async def authenticate(header):
        if header not in ('Bearer owner', 'Bearer other'):
            raise HTTPException(401, 'invalid_session')
        owner = header == 'Bearer owner'
        return {
            'user_id': 'owner' if owner else 'other',
            'portals_enabled': ['relationships', 'work'],
            'portal_privacy': {'relationships': {'access': relationships_open if owner else True}},
        }

    app = FastAPI()
    install_guardian_core(app, db=db, get_current_user=authenticate)
    client = TestClient(app)
    root = '/api/guardian/life-map/records'
    owner = {'Authorization': 'Bearer owner'}
    other = {'Authorization': 'Bearer other'}
    note = {
        'fact_id': 'test-plans', 'portal': 'relationships', 'text': 'Dinner on Friday',
        'source_id': 'Personal note', 'source_span': 'Dinner on Friday',
    }

    assert client.put(root, headers=owner, json=note).status_code == 200
    read = client.get(root + '?portal=relationships', headers=owner)
    assert read.status_code == 200
    assert read.headers['cache-control'] == 'private, no-store'
    assert [item['text'] for item in read.json()['records']] == ['Dinner on Friday']
    assert client.get(root + '?portal=work', headers=owner).json() == {'records': []}
    assert client.get(root + '?portal=relationships', headers=other).json() == {'records': []}
    relationships_open = False
    assert client.get(root + '?portal=relationships', headers=owner).status_code == 403
    assert client.put(root, headers=owner, json={**note, 'expected_revision': 1}).status_code == 403
