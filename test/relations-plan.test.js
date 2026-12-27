import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { activityPlan } from '../data/relations-plan-2027.js';
import { bindActivityPlan, clearActivityPlan, renderActivityPlan } from '../js/relations-plan.js';
import { createActivityPlanHandler } from '../server/relations-plan-handler.js';

test('2027 plan keeps monthly occurrences separate, persists changes and combines filters', async t => {
  assert.equal(new Set(activityPlan.map(row => row.id)).size, 62);
  assert.deepEqual(Array.from({length:12}, (_, i) => activityPlan.filter(row => row.month === i+1).length),
    [4,5,6,5,4,8,5,4,7,5,4,5]);
  let saved = {};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'PUT') {
      const params = new URL(url, 'https://example.org').searchParams;
      const id = params.get('id');
      saved[id] = params.get('done') === 'true';
      return Response.json({id, done:saved[id]});
    }
    return Response.json({statuses:saved});
  });
  const {document, Event} = parseHTML(renderActivityPlan());
  const find = selector => document.querySelector(selector);
  await bindActivityPlan(document, 'live');
  assert.equal(document.querySelectorAll('tbody tr').length, 62);
  find('[data-activity="m1a2"] option[value="1"]').selected = true;
  find('[data-activity="m1a2"]').dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(saved,{m1a2:true});
  clearActivityPlan();
  const fresh = parseHTML(renderActivityPlan()).document;
  await bindActivityPlan(fresh, 'live');
  const input = fresh.querySelector('input');
  input.value = '生日会';
  input.dispatchEvent(new Event('input'));
  assert.equal(fresh.querySelectorAll('tbody tr').length,12);
  fresh.querySelector('[data-status-filter] option[value="1"]').selected = true;
  fresh.querySelector('[data-status-filter]').dispatchEvent(new Event('change'));
  assert.equal(fresh.querySelectorAll('tbody tr').length,1);
  assert.ok(fresh.querySelector('[data-activity="m1a2"].implemented'));
  clearActivityPlan();
});

test('only valid 2027 activity IDs can be updated, one Firebase child at a time', async () => {
  const calls = [];
  const handler = createActivityPlanHandler({
    env:{ DATA_MODE:'live', TASKS_DATABASE_URL:'https://demo.firebaseio.com' },
    requireUser:async () => {}, accessToken:async () => 'test',
    fetch:async (url, options) => {
      calls.push([url, options.body]);
      return Response.json(options.method === 'GET' ? {m1a1:true} : true);
    },
  });
  const res = {setHeader(){},status(code){this.code=code;return this;},json(value){this.data=value;}};
  const url = '/api/training?section=relations-plan';
  await handler({method:'GET',url},res);
  assert.equal(res.data.statuses.m1a1,true);
  assert.equal(res.data.statuses.m1a2,false);
  await handler({method:'PUT',url:url+'&id=m1a1&done=true'},res);
  assert.deepEqual(calls[1],['https://demo.firebaseio.com/vnhr/relationsPlans/2027/m1a1.json','true']);
  for (const query of ['&id=m13a1&done=true','&id=m1a1&done=other']) {
    await handler({method:'PUT',url:url+query},res);
    assert.equal(res.code,400);
  }
  assert.equal(calls.length,2);
});

test('attendance and images save independently, including zero and clearing either field', async () => {
  const calls = [];
  const photo = { id:'test', name:'event.png', dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkWsAAAAASUVORK5CYII=' };
  const handler = createActivityPlanHandler({
    env:{ DATA_MODE:'live', TASKS_DATABASE_URL:'https://demo.firebaseio.com' },
    requireUser:async () => {}, accessToken:async () => 'test',
    fetch:async (url, options) => {
      calls.push([url, options.method, options.body]);
      return Response.json(url.endsWith('photos2027/m1a1.json') ? [photo] : {counts:{m1a1:0}, photoCounts:{m1a1:1}, m1a1:true});
    },
  });
  const res = {setHeader(){},status(code){this.code=code;return this;},json(value){this.data=value;}};
  const url = '/api/training?section=relations-plan';
  async function put(field, value) {
    await handler({method:'PUT',url:url+'&id=m1a1&field='+field,headers:{'content-type':'application/json'},body:{[field]:value}},res);
    return res.code;
  }
  for (const invalid of [-1, 1.25, '2', 1000001]) assert.equal(await put('count', invalid),400);
  assert.equal(await put('photos',[{...photo,dataUrl:'invalid'}]),400);
  assert.equal(await put('photos',Array(5).fill(photo)),400);
  assert.equal(calls.length,0);
  for (const n of [21,0,null]) {
    assert.equal(await put('count',n),200);
    assert.deepEqual(calls.at(-1),['https://demo.firebaseio.com/vnhr/relationsPlans/2027/counts/m1a1.json','PUT',JSON.stringify(n)]);
  }
  for (const photos of [[photo],[{...photo,id:'new'}],[]]) {
    assert.equal(await put('photos',photos),200);
    assert.equal(calls.at(-1)[1],'PATCH');
    assert.deepEqual(JSON.parse(calls.at(-1)[2]),{'2027/photoCounts/m1a1':photos.length,'photos2027/m1a1':photos.length ? photos : null});
  }
  await handler({method:'GET',url:url+'&id=m1a1&field=photos'},res);
  assert.deepEqual(res.data.photos,[photo]);
  await handler({method:'GET',url},res);
  assert.equal(res.data.counts.m1a1,0);
  assert.equal(res.data.photoCounts.m1a1,1);
  assert.equal(res.data.statuses.m1a1,true);
});

test('plan buttons open an editor, preserve zero, and allow removing a saved photo', async () => {
  const {document, Event} = parseHTML('<html><body>'+renderActivityPlan()+'</body></html>');
  const previous = globalThis.document;
  const storage = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const values = new Map();
  const key = 'vnhr.demo.relations-plan.2027.photos.m1a1';
  values.set(key,JSON.stringify([{id:'img',name:'a.png',dataUrl:'data:image/png;base64,iVBORw0KGgo='}]));
  globalThis.document = document;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});
  const create = document.createElement.bind(document);
  document.createElement = tag => {
    const element = create(tag);
    if (tag === 'dialog') {
      element.showModal = () => { element.open = true; };
      element.close = () => { element.open = false; element.remove(); };
    }
    return element;
  };
  const find = selector => document.querySelector(selector);
  try {
    await bindActivityPlan(document,'demo');
    assert.equal(document.querySelectorAll('thead th').length,5);
    const count = '[data-id="m1a1"][data-field="count"]';
    for (const n of ['16','0']) {
      find(count).click();
      find('dialog input').value = n;
      await find('dialog form').onsubmit(new Event('submit'));
      assert.equal(find(count).textContent.trim(),n);
    }
    find('[data-id="m1a1"][data-field="photos"]').click();
    assert.ok(find('dialog img'));
    find('dialog fieldset').onclick({target:find('[data-remove]')});
    await find('dialog form').onsubmit(new Event('submit'));
    assert.equal(values.get(key),'[]');
    assert.equal(find(count).textContent.trim(),'0');
  } finally {
    clearActivityPlan();
    globalThis.document = previous;
    if (storage) Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  }
});

test('training uses saved course IDs and separate paths for status, attendance and photos', async () => {
  const calls = [];
  const handler = createActivityPlanHandler({
    env:{ DATA_MODE:'live', TASKS_DATABASE_URL:'https://demo.firebaseio.com' },
    requireUser:async () => {}, accessToken:async () => 'test',
    trainingDatabase:{get:async()=>({record:{rows:[{id:'custom-course'}]}})},
    fetch:async (url, options) => {
      calls.push([url, options.method, options.body]);
      return Response.json(options.method === 'GET'
        ? {statuses:{'custom-course':true}, counts:{'custom-course':21}, photoCounts:{'custom-course':2}}
        : true);
    },
  });
  const res = {setHeader(){},status(code){this.code=code;return this;},json(value){this.data=value;}};
  const url = '/api/training?section=relations-plan&scope=training';
  const path = 'https://demo.firebaseio.com/vnhr/trainingActivities';
  await handler({method:'GET',url},res);
  assert.equal(res.data.statuses['custom-course'],true);
  assert.equal(res.data.counts['custom-course'],21);
  assert.equal(res.data.photoCounts['custom-course'],2);
  await handler({method:'PUT',url:url+'&id=m1a1&done=true'},res);
  assert.equal(res.code,400);
  await handler({method:'PUT',url:url+'&id=custom-course&done=true'},res);
  assert.deepEqual(calls.at(-1),[path+'/2027/statuses/custom-course.json','PUT','true']);
  const put = {method:'PUT',headers:{'content-type':'application/json'}};
  await handler({...put,url:url+'&id=custom-course&field=count',body:{count:18}},res);
  assert.deepEqual(calls.at(-1),[path+'/2027/counts/custom-course.json','PUT','18']);
  await handler({...put,url:url+'&id=custom-course&field=photos',body:{photos:[]}},res);
  assert.deepEqual(calls.at(-1),[path+'.json','PATCH',JSON.stringify({'2027/photoCounts/custom-course':0,'photos2027/custom-course':null})]);
});
