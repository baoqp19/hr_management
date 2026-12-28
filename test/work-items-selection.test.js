import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';

test('work board preserves multiple owners when saving and reopening a row',async()=>{
  let saved=JSON.stringify([{project:'A',content:'B',owner:'阿德',date:'',progress:0}]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>key==='vnhr.work-items.v1'?saved:null,
    setItem:(_,value)=>{saved=value;}
  }});
  const {document,Event}=parseHTML('<html><body></body></html>');
  globalThis.document=document;
  async function open(version){
    const board=await import('../js/work-items.js?test='+version);
    document.body.innerHTML=board.renderWorkItems(false);
    // Linkedom does not initialize the checked property from markup.
    document.querySelectorAll('input[checked]').forEach(box=>{box.checked=true;});
    board.bindWorkItems();
  }
  const field=()=>document.querySelector('[name="owner"]');
  function toggle(name,checked){
    const box=document.querySelector(`input[type="checkbox"][value="${name}"]`);
    box.checked=checked;
    box.dispatchEvent(new Event('input',{bubbles:true}));
  }
  await open(1);
  toggle('秋梅',true);
  assert.equal(field().value,'阿德、秋梅');
  const form=document.querySelector('form');
  form.reportValidity=()=>true;
  form.dispatchEvent(new Event('submit'));
  assert.equal(JSON.parse(saved)[0].owner,'阿德、秋梅');
  await open(2);
  assert.equal(document.querySelectorAll('.work-owner-chip').length,2);
  const filter=document.querySelector('[data-work-filter]');
  for(const name of ['阿德','秋梅','庆璃']){
    [...filter.options].find(option=>option.textContent===name).selected=true;
    filter.dispatchEvent(new Event('change'));
    assert.equal(document.querySelector('tbody tr').hidden,name==='庆璃');
  }
  toggle('ALL',true);
  assert.equal(field().value,'ALL');
  toggle('庆璃',true);
  toggle('庆璃',false);
  assert.equal(field().value,'庆璃');
});
