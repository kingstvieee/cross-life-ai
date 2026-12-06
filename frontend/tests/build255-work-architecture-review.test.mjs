import test from 'node:test';
import assert from 'node:assert/strict';
import {loadWorkArchitectureReview} from '../scene-src/local-work-architecture-review.mjs';
import {readFile} from 'node:fs/promises';
test('Work review disabled by default',async()=>assert.equal(await loadWorkArchitectureReview({}),null));
for(const flag of ['CI','EAS_BUILD_PROFILE','CM_BUILD_ID','STAAR_PRIVATE_DEVICE_QA_BUILD','STAAR_INTERNAL_TESTFLIGHT_GUARDIAN'])test('Work review refuses '+flag,async()=>assert.rejects(loadWorkArchitectureReview({[flag]:'1',STAAR_LOCAL_WORK_ARCHITECTURE_GLB:'unused'}),/local only/));
test('Work review rejects incomplete asset pair',async()=>assert.rejects(loadWorkArchitectureReview({STAAR_LOCAL_WORK_COLLISION_GLB:'unused'}),/Both Work/));
test('Work review rejects invalid asset',async()=>assert.rejects(loadWorkArchitectureReview({STAAR_LOCAL_WORK_ARCHITECTURE_GLB:new URL(import.meta.url),STAAR_LOCAL_WORK_COLLISION_GLB:'unused'}),/integrity failed/));
test('Work review accepts exact local geometry when provided', {skip:!process.env.STAAR_LOCAL_WORK_ARCHITECTURE_GLB},async()=>{const a=await loadWorkArchitectureReview();assert.equal(a.productionApproved,false);assert.equal(a.internalQaOnly,true);assert.equal(Buffer.from(a.glbBase64,'base64').length,7995044);assert.equal(Buffer.from(a.collisionGlbBase64,'base64').length,59612);});
