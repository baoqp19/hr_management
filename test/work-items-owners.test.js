import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workItemOwnerPhotos,workItemOwnerStyle,normalizeWorkItemOwner} from '../js/work-items-owners.js';

test('each owner has a distinct supplied PNG and legacy spelling retains its owner color',async()=>{
  assert.deepEqual(Object.keys(workItemOwnerPhotos),['阿德','庆璃','秋梅','茂丹','英诗']);
  assert.equal(normalizeWorkItemOwner('茂但'),'茂丹');
  assert.equal(workItemOwnerStyle('茂但'),workItemOwnerStyle('茂丹'));
  const styles=new Set();
  for(const [owner,photo] of Object.entries(workItemOwnerPhotos)){
    const bytes=await readFile(new URL(`../${photo.src}`,import.meta.url));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');styles.add(workItemOwnerStyle(owner));
  }
  assert.equal(styles.size,5);
  assert.equal(workItemOwnerPhotos.ALL,undefined);
});
