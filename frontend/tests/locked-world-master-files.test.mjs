import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { LOCKED_WORLD_REQUIREMENTS } from '../src/locked-world-acceptance.ts';
// home, creativity, style and staarsonic were replaced by the owner on 2026-12-02 (B259, see locked/README.md).
const lockedGitBlobSha = {
  "homepage.png": "61537108c9016f619ac6a4e7bb0c3dd400a1ce87",
  "home.png": "35f08a889f99526679d324537590051961bb2515",
  "work.png": "e72a7eda6d27e0a12b157bafe82b6379c0a4f882",
  "creativity.png": "4b5d289a1c010f19e0ee3de463c9aa5268321390",
  "wellbeing.png": "e477880f76a25efe1660c4bd0bd61a5a557ebab1",
  "love.png": "b4069bd72889ecd84a92db9869081e23bd165fae",
  "love-singles.png": "194c0a773dbe6987f6996a48bbf711d5a80fb812",
  "events.png": "02ee2e59b3e7c9d785ef2555b0590cd7ae8cad52",
  "style.png": "13cdb5a7beb9d46dcbf81a436af24302edac0da0",
  "staarverse.png": "7c3546950a2756121f0414bdc66acd3b306e9d9a",
  "staarsonic.png": "409a4ea9fa5d853781b9631395b9643e3adb1080"
};
const masters = {
  home: 'home.png', work: 'work.png', creativity: 'creativity.png',
  wellbeing: 'wellbeing.png', relationships: 'love.png', events: 'events.png',
  style: 'style.png', staarverse: 'staarverse.png', staarsonic: 'staarsonic.png',
};
test('all nine world references plus the separate Singles realm remain present',()=>{
  assert.deepEqual(Object.keys(masters), Object.keys(LOCKED_WORLD_REQUIREMENTS));
  for (const name of [...Object.values(masters), 'love-singles.png','homepage.png']) {
    const path=new URL('../assets/images/staarwardd/locked/'+name,import.meta.url);
    const sample=readFileSync(path);
    assert.ok(statSync(path).size>1000,name+' is missing or empty');
    assert.equal(sample.subarray(0,8).toString('hex'),'89504e470d0a1a0a',name+' must remain a PNG reference master');
    const gitBlobSha = createHash('sha1').update(`blob ${sample.length}\0`).update(sample).digest('hex');
    assert.equal(gitBlobSha, lockedGitBlobSha[name], name+' must match the founder-locked master blob');
  }
});
test('portal reference masters are not mislabeled as production 3D rigs',()=>{
 const text=readFileSync(new URL('../assets/images/staarwardd/locked/README.md',import.meta.url),'utf8');
 assert.match(text,/approved visual references, not 3D meshes/);
 assert.match(text,/love-singles\.png/);
});
