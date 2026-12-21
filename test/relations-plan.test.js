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
