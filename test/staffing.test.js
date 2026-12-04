import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { staffingHistory, staffingGroups, staffingFields } from '../data/staffing-history.js';
import { staffingRates, latestStaffingRates, staffingRatio, validateStaffingPeriod, validateStaffingList } from '../js/staffing-model.js';
import { renderStaffing, configureStaffing, bindStaffing, clearStaffing } from '../js/staffing-ui.js';
import { StaffingStore, staffingStore } from '../js/staffing-store.js';
import { createStaffingDatabase, createStaffingHandler } from '../server/staffing-handler.js';
import { HttpError } from '../server/auth.js';
import { setLocale, localize } from '../js/i18n.js';
import { percent } from '../js/utils.js';

const input = () => ({ id: 'month-2026-12-01', type: 'month', startDate: '2026-12-01', revision: null,
  groups: Object.fromEntries(staffingGroups.map(group => [group.id, Object.fromEntries(staffingFields.map((field, i) => [field, [100, 80, 20, 120, 108][i]]))])),
});
const remote = data => ({ ...data, revision: 'revision-1', updatedAt: '2026-12-03T00:00:00Z' });
const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
const request = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body });

// LinkeDOM does not implement native dialog methods; exercise the lifecycle events
// here while the browser supplies focus trapping and Escape behavior in production.
function enableDialogs(document, DOMEvent) {
  const createElement = document.createElement.bind(document);
  document.createElement = (name, ...args) => {
    const element = createElement(name, ...args);
    if (name === 'dialog') {
      Object.defineProperty(element, 'open', { get:()=>element.hasAttribute('open') });
      element.showModal = () => element.setAttribute('open', '');
      element.close = () => { if (element.open) { element.removeAttribute('open'); element.dispatchEvent(new DOMEvent('close')); } };
    }
    return element;
  };
}

test('staffing reference retains supplied totals and monthly ratios without summing mismatched source rows', () => {
  assert.equal(staffingHistory.length, 11);
  assert.deepEqual(staffingHistory.at(-1).groups.bu1, { cnBudget:136, cnAssigned:140, cnTravel:1, vnBudget:203, vnActive:213, ratio:1.52 });
  assert.deepEqual(staffingHistory.at(-1).groups.bu3, { cnBudget:289, cnAssigned:231, cnTravel:32, vnBudget:360, vnActive:376, ratio:1.63 });
  assert.equal(staffingHistory[0].groups.overall.cnBudget, 573);
  assert.equal(staffingHistory[0].groups.bu1.cnBudget + staffingHistory[0].groups.bu3.cnBudget + staffingHistory[0].groups.peripheral.cnBudget, 577);
  assert.equal(staffingRatio(staffingHistory.at(-1).groups.peripheral), 3.48);
});

test('staffing rates follow supplied formulas, preserve over-100% values and distinguish missing from zero', () => {
  assert.deepEqual(staffingRates(input().groups.bu1), { cn:.8, vn:.9 });
  assert.equal(staffingRates({ cnBudget:100, cnAssigned:0, cnTravel:5, vnActive:0, vnBudget:10 }).cn, 0);
  assert.equal(staffingRates({ cnBudget:136, cnAssigned:140, cnTravel:1 }).cn, 140 / 136);
  assert.equal(staffingRates({ cnBudget:100, cnAssigned:80, cnTravel:null }).cn, .8);
  assert.equal(staffingRates({ cnBudget:0, cnAssigned:0 }).cn, null);
  assert.equal(staffingRates({ vnActive:213, vnBudget:203 }).vn, 213 / 203);
  assert.equal(staffingRates({ cnAssigned:8, cnTravel:null, vnActive:0, vnBudget:0 }).cn, null);
  assert.equal(staffingRates({ vnActive:0, vnBudget:0 }).vn, null);
  assert.equal(staffingRatio({ vnActive:108, cnAssigned:31 }), 108 / 31);
  assert.equal(staffingRatio({ vnActive:0, cnAssigned:0 }), null);
});

test('manual periods validate real dates and integer fields; Firebase omitted null rows rehydrate as missing values', () => {
  for (const patch of [{ startDate:'2026-02-30', id:'month-2026-02-30' }, { startDate:'2026-12-07', id:'month-2026-12-07' }, { id:'../tasks' }, { type:'reference' }, {type:'week', id:'week-2026-12-07', startDate:'2026-12-07'}]) assert.throws(() => validateStaffingPeriod({ ...input(), ...patch }));
  for (const value of [-1, 1.5, '12', NaN, 1000001]) {
    const data = input(); data.groups.bu1.cnBudget = value;
    assert.throws(() => validateStaffingPeriod(data));
  }
  const data = remote(input()); delete data.groups.overall;
  assert.deepEqual(validateStaffingList({ [data.id]: data })[0].groups.overall, Object.fromEntries(staffingFields.map(field => [field, null])));
  const clean = validateStaffingPeriod({ ...input(), injected:'secret' });
  assert.equal('injected' in clean, false);
  const monthly = { ...input(), id:'month-2026-12-01', type:'month', startDate:'2026-12-01' };
  assert.equal(validateStaffingPeriod(monthly).type, 'month');
});

test('latest staffing rates use complete same-month pairs per group, preserving zero and skipping incomplete months', () => {
  const november = { ...input(), startDate: '2026-11-01' };
  const december = input();
  december.groups.bu1 = { cnBudget:1, cnAssigned:null, vnBudget:200, vnActive:0 };
  december.groups.bu3 = {};
  const january = { ...input(), startDate:'2027-01-01', groups:{ bu1:{cnBudget:0, cnAssigned:0} } };
  const periods = [december, november, january];
  const rates = latestStaffingRates(periods, 'bu1');
  assert.deepEqual(rates.cn, { value:.8, period:november });
  assert.deepEqual(rates.vn, { value:0, period:december });
  assert.deepEqual(latestStaffingRates(periods, 'bu3').cn, { value:.8, period:november });
  assert.deepEqual(latestStaffingRates(periods, 'missing').vn, { value:null, period:null });
  assert.deepEqual(latestStaffingRates(periods, 'bu1', '2026-11-01').vn, { value:.9, period:november });
  assert.deepEqual(latestStaffingRates(periods, 'bu1', '2026-10-01').cn, { value:null, period:null });
  assert.equal(periods[0], december);
});

test('staffing cards follow the selected month, fall back only to earlier complete pairs, and update after saving and refresh', async () => {
  const originalDocument = globalThis.document;
  const originalStorage = globalThis.localStorage;
  const storage = new Map();
  const { document, Event:DOMEvent } = parseHTML('<html><body></body></html>').window;
  globalThis.document = document;
  globalThis.localStorage = { getItem:key=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,value) };
  const rate = (card, color) => document.querySelectorAll('.staffing-rate-card')[card].querySelector(`.staffing-rate.${color}`);
  try {
    configureStaffing({mode:'demo'});
    document.body.innerHTML = renderStaffing(); bindStaffing(); await staffingStore.load();
    const select = document.querySelector('[data-staffing-period]');
    select.querySelector('[value="month-2026-12-01"]').selected = true; select.dispatchEvent(new DOMEvent('change'));
    const previous = rate(0, 'blue').querySelector('strong').textContent;
    assert.notEqual(previous, '—');
    assert.match(rate(0, 'blue').querySelector('small').textContent, /11/);
    const partial = input();
    for (const group of staffingGroups) for (const field of staffingFields) partial.groups[group.id][field] = null;
    partial.groups.bu1.cnBudget = 1;
    const saved = await staffingStore.save(partial);
    assert.equal(rate(0, 'blue').querySelector('strong').textContent, previous);
    assert.match(rate(1, 'purple').querySelector('small').textContent, /11/);
    saved.groups.bu1.cnAssigned = 0;
    saved.groups.bu1.vnBudget = 200; saved.groups.bu1.vnActive = 180;
    await staffingStore.save(saved);
    await staffingStore.load({refresh:true});
    assert.equal(rate(0, 'blue').querySelector('strong').textContent, '0%');
    assert.equal(rate(0, 'purple').querySelector('strong').textContent, '90%');
    assert.match(rate(0, 'blue').querySelector('small').textContent, /12/);
    assert.match(rate(1, 'blue').querySelector('small').textContent, /11/);
    const historical = document.querySelector('[data-staffing-period]');
    historical.querySelector('[value="month-2026-01-01"]').selected = true; historical.dispatchEvent(new DOMEvent('change'));
    assert.equal(rate(0, 'purple').querySelector('strong').textContent, percent(staffingRates(staffingHistory[0].groups.bu1).vn));
    assert.equal(rate(0, 'purple').querySelector('small').textContent, '2026年1月');
    assert.equal(document.querySelectorAll('.staffing-table thead .is-current')[0].textContent, '2026年1月');
    const july = document.querySelector('[data-staffing-period]');
    july.querySelector('[value="month-2026-07-01"]').selected = true; july.dispatchEvent(new DOMEvent('change'));
    for (const [index, group] of ['bu1', 'bu3', 'peripheral'].entries()) {
      const expected = staffingRates(staffingHistory[6].groups[group]);
      assert.equal(rate(index, 'blue').querySelector('strong').textContent, percent(expected.cn));
      assert.equal(rate(index, 'purple').querySelector('strong').textContent, percent(expected.vn));
      assert.equal(rate(index, 'purple').querySelector('small').textContent, '2026年7月');
      assert.equal(document.querySelectorAll('.staffing-rate-heading small')[index].textContent, '2026年7月');
    }
  } finally {
    document.body.innerHTML = ''; clearStaffing();
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
    if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage;
  }
});

test('staffing UI shows three department cards, source row groups and Vietnamese translations', () => {
  const doc = parseHTML(`<html><body>${renderStaffing()}</body></html>`).document;
  assert.equal(doc.querySelectorAll('.staffing-rate-card').length, 3);
  assert.equal(doc.querySelectorAll('.staffing-table tbody tr').length, 24);
  assert.equal(doc.querySelectorAll('.staffing-table tbody tr:first-child td').length, 12);
  assert.equal(doc.querySelector('.staffing-table tbody tr:first-child td:last-child').textContent, '—');
  assert.match(doc.querySelector('.staffing-formula').textContent, /派驻 ÷ 编制/);
  setLocale('vi-VN');
  try {
    const vietnamese = parseHTML(`<html><body>${renderStaffing()}</body></html>`).document;
    localize(vietnamese);
    const walker = vietnamese.createTreeWalker(vietnamese, 4);
    let node;
    while ((node = walker.nextNode())) if (!node.parentElement?.closest('[data-source-content]')) assert.equal(/\p{Script=Han}/u.test(node.nodeValue), false, node.nodeValue);
  } finally { setLocale('zh-CN'); }
});

test('staffing API authorizes before database access and rejects invalid writes without persisting', async () => {
  let touched = false;
  const handler = createStaffingHandler({ env:{ DATA_MODE:'live' }, requireUser:async () => { throw new HttpError(401, 'SIGN_IN_REQUIRED'); }, database:{ list() { touched = true; } } });
  const denied = response(); await handler(request('GET'), denied);
  assert.equal(denied.statusCode, 401); assert.equal(touched, false);
  const invalid = response();
  const allowed = createStaffingHandler({ env:{ DATA_MODE:'live' }, requireUser:async()=>{}, database:{ get(){touched=true;} } });
  await allowed(request('PUT', { ...input(), id:'reference-01' }), invalid);
  assert.equal(invalid.statusCode,400); assert.equal(touched,false);
});

test('monthly editor defaults to December, preserves blanks and updates the table and rates after saving and reloading', async () => {
  const originalDocument = globalThis.document;
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  const { document, Event: DOMEvent } = parseHTML('<html><body></body></html>').window;
  enableDialogs(document, DOMEvent);
  globalThis.document = document;
  globalThis.localStorage = { getItem:key => values.get(key) ?? null, setItem:(key, value) => values.set(key, value) };
  try {
    configureStaffing({mode:'demo'});
    document.body.innerHTML = renderStaffing();
    bindStaffing(); await staffingStore.load();
    document.querySelector('[data-staffing-new]').click();
    assert.equal(document.querySelector('#staffing-modal').open, true);
    assert.equal(document.querySelector('#staffing-section [data-staffing-form]'), null);
    assert.equal(document.querySelector('[name="periodType"]'), null);
    const month = document.querySelector('[name="periodDate"]');
    assert.equal(month.type, 'month'); assert.match(month.value, /^20\d{2}-12$/);
    for (const [name, value] of Object.entries({'bu1.cnBudget':100, 'bu1.cnAssigned':125, 'bu1.cnTravel':0, 'bu1.vnBudget':200, 'bu1.vnActive':180})) {
      const field = document.querySelector(`[name="${name}"]`); field.value = String(value); field.dispatchEvent(new DOMEvent('input', {bubbles:true}));
    }
    document.querySelector('[data-staffing-form]').dispatchEvent(new DOMEvent('submit', {bubbles:true, cancelable:true}));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(document.querySelector('[data-staffing-form]'), null);
    assert.equal(staffingStore.periods[0].groups.bu1.cnTravel, 0);
    assert.equal(staffingStore.periods[0].groups.bu3.cnBudget, null);
    assert.match(document.querySelector('.staffing-rate-card').textContent, /125%/);
    assert.equal(document.querySelectorAll('.staffing-table tbody tr:first-child td').length, 12);
    await staffingStore.load({refresh:true});
    assert.equal(staffingStore.periods[0].groups.bu1.cnAssigned, 125);
    document.querySelector('[data-staffing-edit]').click();
    assert.equal(document.querySelector('[name="bu1.cnAssigned"]').value, '125');
    assert.equal(document.querySelector('[name="bu3.cnBudget"]').value, '');
  } finally {
    document.body.innerHTML = ''; clearStaffing();
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
    if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage;
  }
});

test('staffing writes persist across clients and reject stale revisions or conditional-write races', async () => {
  const rows = new Map();
  const database = {
    async list(){ return Object.fromEntries(rows); },
    async get(id){ return { period:rows.get(id) || null, etag:rows.get(id)?.revision || 'null' }; },
    async put(period, etag){ if((rows.get(period.id)?.revision || 'null') !== etag) throw new HttpError(409,'STAFFING_CONFLICT'); rows.set(period.id, period); },
  };
  const handler = createStaffingHandler({ env:{DATA_MODE:'live'}, requireUser:async()=>{}, database });
  const first = response(); await handler(request('PUT', input()), first);
  assert.equal(first.statusCode,201);
  const loaded = response(); await handler(request('GET'),loaded);
  assert.equal(loaded.body.periods[0].groups.bu1.vnActive,108);
  const conflict = response(); await handler(request('PUT', input()), conflict);
  assert.equal(conflict.statusCode,409);
  const edit = { ...first.body.period, groups: structuredClone(first.body.period.groups) }; edit.groups.bu1.vnActive=110;
  const writes = await Promise.all([0,1].map(async () => { const res=response(); await handler(request('PUT', edit),res); return res.statusCode; }));
  assert.deepEqual(writes.sort(),[200,409]);
});

test('staffing modal survives refreshes and failed saves, blocks dismissal while saving and clears on logout', async () => {
  const originalDocument = globalThis.document;
  const original = {fetchPeriods:staffingStore.fetchPeriods, savePeriod:staffingStore.savePeriod, authenticated:staffingStore.authenticated};
  const {document, Event:DOMEvent} = parseHTML('<html><body></body></html>').window;
  enableDialogs(document, DOMEvent); globalThis.document=document;
  let finish, rejectSave;
  Object.assign(staffingStore, {
    authenticated:()=>true, fetchPeriods:async()=>[],
    savePeriod:period=>new Promise((resolve,reject)=>{finish=()=>resolve(remote(period)); rejectSave=()=>reject(new Error('Network unavailable'));}),
  });
  try {
    configureStaffing({mode:'live'}); document.body.innerHTML=renderStaffing(); bindStaffing(); await staffingStore.load();
    document.querySelector('[data-staffing-new]').click();
    const modal=document.querySelector('#staffing-modal');
    const form=modal.querySelector('form');
    const field=form.querySelector('[name="bu1.cnBudget"]'); field.value='456'; field.dispatchEvent(new DOMEvent('input',{bubbles:true}));
    await staffingStore.load({refresh:true});
    assert.equal(modal.querySelector('form'),form);
    assert.equal(field.value,'456');
    assert.equal(document.querySelectorAll('#staffing-modal').length,1);
    form.dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
    assert.equal(staffingStore.status,'saving');
    assert.equal(field.disabled,true);
    assert.equal(modal.querySelector('[data-staffing-cancel]').disabled,true);
    const escape=new DOMEvent('cancel',{cancelable:true}); modal.dispatchEvent(escape);
    assert.equal(escape.defaultPrevented,true); assert.equal(modal.open,true);
    rejectSave(); await new Promise(resolve=>setImmediate(resolve));
    assert.equal(modal.open,true);
    assert.equal(modal.querySelector('form'),form);
    assert.equal(field.disabled,false); assert.equal(field.value,'456');
    assert.equal(modal.querySelector('.staffing-editor-error').hidden,false);
    form.dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
    finish(); await new Promise(resolve=>setImmediate(resolve));
    assert.equal(modal.open,false); assert.equal(modal.querySelector('form'),null);
    document.querySelector('[data-staffing-new]').click();
    modal.querySelector('[data-staffing-cancel]').click();
    assert.equal(modal.open,false); assert.equal(modal.querySelector('form'),null);
    document.querySelector('[data-staffing-edit]').click();
    clearStaffing();
    assert.equal(modal.open,false); assert.equal(modal.textContent,'');
  } finally {
    document.body.innerHTML=''; clearStaffing(); Object.assign(staffingStore,original);
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document=originalDocument;
  }
});

test('live historical months are editable and saved overrides reload into the same column without changing the reference', async () => {
  const originalDocument = globalThis.document;
  const original = { fetchPeriods:staffingStore.fetchPeriods, savePeriod:staffingStore.savePeriod, authenticated:staffingStore.authenticated, storage:staffingStore.storage };
  const rows = new Map();
  const database = {
    async list() { return Object.fromEntries(rows); },
    async get(id) { return {period:rows.get(id) || null, etag:rows.get(id)?.revision || 'null'}; },
    async put(period, etag) {
      if ((rows.get(period.id)?.revision || 'null') !== etag) throw new HttpError(409, 'STAFFING_CONFLICT');
      rows.set(period.id, period);
    },
  };
  const handler = createStaffingHandler({env:{DATA_MODE:'live'}, requireUser:async()=>{}, database});
  const call = async (method, body) => {
    const result = response(); await handler(request(method, body), result);
    assert.ok(result.statusCode < 300, JSON.stringify(result.body)); return result.body;
  };
  const {document, Event:DOMEvent} = parseHTML('<html><body></body></html>').window;
  enableDialogs(document, DOMEvent);
  globalThis.document = document;
  Object.assign(staffingStore, {
    authenticated:()=>true,
    fetchPeriods:async()=> (await call('GET')).periods,
    savePeriod:async period => (await call('PUT', period)).period,
    storage:()=>{throw Error('Live data must not use browser storage');},
  });
  const open = async () => {
    configureStaffing({mode:'live'}); document.body.innerHTML = renderStaffing(); bindStaffing(); await staffingStore.load();
  };
  try {
    await open();
    assert.equal(document.querySelector('[data-staffing-edit]').disabled, false);
    document.querySelector('[data-staffing-edit]').click();
    assert.equal(document.querySelector('[name="periodDate"]').value, '2026-11');
    assert.equal(document.querySelector('[name="periodDate"]').disabled, true);
    assert.equal(document.querySelector('[name="bu1.cnBudget"]').value, '136');
    for (const [name, value] of Object.entries({'bu1.cnBudget':'200', 'bu1.cnAssigned':'0'})) {
      const field=document.querySelector(`[name="${name}"]`); field.value=value; field.dispatchEvent(new DOMEvent('input',{bubbles:true}));
    }
    document.querySelector('[data-staffing-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(rows.get('month-2026-11-01').groups.bu1.cnBudget, 200);
    assert.equal(rows.get('month-2026-11-01').groups.bu3.cnAssigned, 231);
    assert.match(document.querySelector('.staffing-rate-card').textContent, /0%/);
    assert.equal(staffingHistory.at(-1).groups.bu1.cnBudget, 136);
    document.body.innerHTML = ''; clearStaffing(); await open();
    assert.equal(document.querySelectorAll('.staffing-table tbody tr:first-child td').length, 12);
    assert.equal(document.querySelectorAll('.staffing-table tbody tr:nth-child(7) td')[10].textContent, '200');
    document.querySelector('[data-staffing-edit]').click();
    assert.equal(document.querySelector('[name="bu1.cnAssigned"]').value, '0');
    assert.equal(document.querySelector('[name="bu1.cnBudget"]').value, '200');
  } finally {
    document.body.innerHTML=''; clearStaffing(); Object.assign(staffingStore, original);
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document=originalDocument;
  }
});

test('staffing database writes only its private path with server credentials and ETag preconditions', async () => {
  const calls = [];
  const database = createStaffingDatabase({ TASKS_DATABASE_URL:'https://example.firebaseio.com' }, { accessToken:async()=> 'private-token', fetch:async (url, options) => { calls.push({url,options}); return new Response('null',{headers:{etag:'null-etag'}}); } });
  await database.get(input().id); await database.put(remote(input()),'null-etag');
  assert.ok(calls.every(call=>call.url.includes('/vnhr/staffingPeriods/month-2026-12-01.json')));
  assert.equal(calls[1].options.headers.Authorization,'Bearer private-token');
  assert.equal(calls[1].options.headers['If-Match'],'null-etag');
});

test('staffing store does not fetch signed-out data, discards late reads and never reports a failed save as success', async () => {
  let authenticated=false, resolveRead, calls=0;
  const store = new StaffingStore({ authenticated:()=>authenticated, fetchPeriods:()=>{calls++; return new Promise(resolve=>{resolveRead=resolve;});} });
  store.configure({mode:'live'}); await store.load(); assert.equal(calls,0);
  authenticated=true; const pending=store.load(); await Promise.resolve(); store.clear(); resolveRead([remote(input())]); await pending;
  assert.deepEqual(store.periods,[]);
  let stored;
  const demo = new StaffingStore({ storage:()=>({getItem:()=>stored || null, setItem:(_key,value)=>{stored=value;}}) });
  await demo.load(); const saved=await demo.save(input());
  const reloaded = new StaffingStore({storage:()=>({getItem:()=>stored,setItem(){throw new Error('Disk full');}})});
  await reloaded.load(); assert.equal(reloaded.periods[0].revision,saved.revision);
  await assert.rejects(reloaded.save(reloaded.periods[0])); assert.equal(reloaded.error,'STAFFING_UNAVAILABLE');
  assert.equal(reloaded.periods[0].revision,saved.revision);
});
