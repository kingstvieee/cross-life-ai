import test from 'node:test';
import assert from 'node:assert/strict';
import {loadAuthoredRoomArchive, permitsAuthoredRoomArchive} from '../scene-src/authored-room-qa.mjs';
const exact={EAS_BUILD_PROFILE:'production',STAAR_INTERNAL_TESTFLIGHT_GUARDIAN:'1',STAAR_INTERNAL_HOME_REVIEW:'1',STAAR_PRIVATE_AUTHORED_ROOM_QA_ALLOWED:'1',STAAR_PRIVATE_AUTHORED_ROOM_QA:'1'};
test('the signed archive gate rejects every missing capability and never silently falls through',async()=>{
 assert.equal(permitsAuthoredRoomArchive(exact),true);
 for (const key of Object.keys(exact)) {
  const next={...exact};delete next[key];
  assert.equal(permitsAuthoredRoomArchive(next),false,key);
  if (key!=='STAAR_PRIVATE_AUTHORED_ROOM_QA') await assert.rejects(loadAuthoredRoomArchive('.',next),/only allowed/);
 }
 assert.equal(permitsAuthoredRoomArchive({...exact,STAAR_PRIVATE_DEVICE_QA_BUILD:'1'}),false);
 assert.equal(await loadAuthoredRoomArchive('.',{}),null);
});
