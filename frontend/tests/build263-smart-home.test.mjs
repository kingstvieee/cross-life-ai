import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const devices = await read('../../backend/residence_devices.py'), scheduler = await read('../../backend/residence_scheduler.py');
const modules = await read('../../backend/residence_modules.py'), server = await read('../../backend/server.py'), ui = await read('../components/staarwardd/residence-modules.tsx');

test('B263 real device platforms are reached only when configured and explicitly allowed; simulated hardware is development only', () => {
  assert.match(devices, /return self\.configured\(\) and os\.environ\.get\("RESIDENCE_LIVE_DEVICES"\) == "1"/);
  assert.match(devices, /return os\.environ\.get\("RESIDENCE_SIMULATION"\) == "1"/);
  for (const adapter of ['class TTLockAdapter', 'class TuyaAdapter', 'class SmartThingsAdapter', 'class SimulatedAdapter']) assert.ok(devices.includes(adapter), adapter);
  assert.match(devices, /Google Home devices are controlled through Google's native Home APIs inside the app; there is no server adapter\./);
  assert.match(modules, /if not adapters\["simulated"\]\.available\(\):\s*raise HTTPException\(404, "Not found"\)/); // the simulator switch does not exist outside development
  assert.doesNotMatch(devices, /TUYA_CLIENT_SECRET\s*=|TTLOCK_ACCESS_TOKEN\s*=|SMARTTHINGS_TOKEN\s*=/); // credentials come from the server environment only
});

test('B263 a receipt is "confirmed" only when the platform reported the asked-for state; desired and reported are kept apart', () => {
  assert.match(devices, /await self\.mark\(receipt, "confirmed" if matches\(change, reported\) else "unconfirmed"/);
  assert.match(devices, /await self\.mark\(receipt, "recorded", "no platform linked: desired state only"\)/);
  assert.match(devices, /await self\.mark\(receipt, "not_sent"/);
  assert.match(devices, /await asyncio\.wait_for\(adapter\.send\(device, change\), self\.timeout\)/);
  assert.match(devices, /return \{\*\*prior, "duplicate": True\}/);
  assert.match(modules, /"desired": d\["settings"\], "reported": reported/);
  assert.match(ui, /reported: \$\{device\.reported \? deviceSummary\(device\.kind, device\.reported\) : 'nothing yet'\}/);
  assert.match(ui, /confirmed: 'done: the device reported it'/);
});

test('B263 unlocking, stopping a camera and disarming always wait for the account\'s typed approval', () => {
  assert.match(devices, /if kind == "lock" and change\.get\("locked"\) is False:\s*return "unlock"/);
  assert.match(devices, /if receipt\["sensitive"\]:/);
  assert.match(devices, /if a\["used"\]:\s*raise PermissionError\("That approval was already used\."\)/);
  assert.match(devices, /if time\.time\(\) > a\["expires_at"\]:/);
  assert.match(modules, /if body\.mode == "disarmed" and \(await security_of\(user_id\)\)\["mode"\] != "disarmed":/);
  assert.match(ui, /Type “\{a\.phrase\}” to approve\. This approval expires in two minutes\./);
  assert.match(ui, /residence\('\/approvals\/' \+ a\.id \+ '\/approve', \{ method: 'POST', body: JSON\.stringify\(\{ phrase: typed\[a\.id\] \?\? '' \}\) \}\)/);
});

test('B263 the scheduler is opt-in, runs each occurrence once, respects quiet hours and never performs a sensitive action', () => {
  assert.match(scheduler, /return os\.environ\.get\("RESIDENCE_SCHEDULER"\) == "1"/);
  assert.match(scheduler, /residence_scene_runs\.insert_one\(\{\*\*record, "_id": "residence-run:" \+ key\}\)/);
  assert.match(server, /await db\.residence_scene_runs\.create_index\("run_key", unique=True\)/);
  assert.match(server, /if residence_scheduler\.enabled\(\):/);
  assert.match(scheduler, /in_quiet_hours\(local\.astimezone\(timezone\.utc\)\.astimezone\(tz\), settings\.get\("quiet_start"\), settings\.get\("quiet_end"\)\) and not scene\.get\("allow_in_quiet_hours"\)/);
  assert.match(scheduler, /record\["status"\] = classify_results\(results\)/);
  assert.match(scheduler, /if now - local\.astimezone\(timezone\.utc\) > MAX_CATCH_UP:\s*record\["status"\] = "missed"/);
});
