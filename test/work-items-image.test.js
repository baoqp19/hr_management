import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {createWorkItemsSnapshot,downloadWorkItemsImage,workItemsCaption} from '../js/work-items-image.js';

function fixture() {
  const {document}=parseHTML('<html><body><section><table><tbody><tr><td><input name="project" value="A"></td><td><textarea name="content">Line 1\n&lt;img src=x&gt;</textarea></td><td><input name="owner" value="阿德"></td><td><input name="date" value="2026-12-18"></td><td><input name="progress" value="30"></td></tr><tr hidden><td><input name="project" value="Hidden project"></td></tr></tbody></table></section></body></html>');
  document.querySelector('textarea').value='Line 1\n<img src=x>';
  return {document,root:document.querySelector('section')};
}
test('meeting snapshot captures current values, caption and four columns without progress or controls',()=>{
  const {document,root}=fixture();root.querySelector('[name="project"]').value='Unsaved change';
  root.querySelector('[name="owner"]').value='阿德、秋梅';
  const {host,stage}=createWorkItemsSnapshot(root,document);
  assert.deepEqual([...stage.querySelectorAll('td span')].map(node=>node.textContent),['阿德','秋梅']);
  assert.equal(stage.querySelectorAll('th').length,4);
  assert.match(stage.textContent,/Unsaved change/);
  assert.ok(stage.textContent.includes(workItemsCaption));
  assert.match(stage.textContent,/18\/12\/2026/);
  assert.match(stage.textContent,/<img src=x>/);
  assert.doesNotMatch(stage.textContent,/完成进度|30%|Hidden project/);
  assert.equal(stage.querySelector('input,textarea,select,button,img'),null);
  assert.ok(root.querySelector('[name="progress"]'));
  host.remove();
});
test('PNG export saves the rendered image and cleans up on both success and failure',async()=>{
  const {document,root}=fixture();let saved;
  const render=async(stage,options)=>{assert.equal(options.width,1400);assert.equal(stage.querySelectorAll('th').length,4);return new Blob(['png'],{type:'image/png'});};
  // The DOM test environment has no layout engine.
  const create=document.createElement.bind(document);
  document.createElement=(...args)=>{const element=create(...args);element.getBoundingClientRect=()=>({height:600});Object.defineProperty(element,'scrollHeight',{value:600});return element;};
  await downloadWorkItemsImage(root,{doc:document,render,save:blob=>{saved=blob;}});
  assert.equal(saved.type,'image/png');assert.equal(document.body.children.length,1);
  await assert.rejects(downloadWorkItemsImage(root,{doc:document,render:async()=>{throw Error('renderer failed');}}),/renderer failed/);
  assert.equal(document.body.children.length,1);
});
