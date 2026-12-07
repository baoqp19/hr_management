import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { initialSeedRecord, validateSeedRecord, seedTotals, seedSheetView } from '../js/seed-instructors-model.js';
import { seedInstructors } from '../data/seed-instructors.js';
import { SeedInstructorStore, seedInstructorStore, seedDemoKey } from '../js/seed-instructors-store.js';
import { configureSeedInstructors, clearSeedInstructors, renderSeedInstructors, bindSeedInstructors, closeSeedInstructorEditor } from '../js/seed-instructors.js';
import { createSeedInstructorHandler, createSeedInstructorDatabase } from '../server/seed-instructors-handler.js';
import { HttpError } from '../server/auth.js';
import { setLocale, getLocale, localize } from '../js/i18n.js';

const response = () => ({ headers:{}, setHeader(k,v){this.headers[k]=v;}, status(code){this.statusCode=code;return this;}, json(body){this.body=body;return this;} });
const request = (method, body) => ({method, headers:{'content-type':'application/json'}, body});
const tick = () => new Promise(resolve => setImmediate(resolve));
const remote = record => ({...record,revision:'version-1',updatedAt:'2026-12-07T00:00:00Z'});
function memoryDatabase() {
  let record = null; let version = 0;
  return {
    async get(){return {record:structuredClone(record),etag:String(version)};},
    async put(value, etag){if(etag !== String(version))throw new HttpError(409,'SEED_CONFLICT');record=structuredClone(value);version++;},
  };
}

test('seed data validates and cleans every editable field; missing counts stay missing in both sheets and totals', () => {
  const record = initialSeedRecord();
  assert.deepEqual(seedTotals(record.rows), [219,3,216,12,22,2]);
  record.rows[0].participants = null;
  record.rows[1].resigned = 0;
  record.rows[1].notes = 'First line\nSecond line';
  const stored = remote(record); delete stored.rows[0].participants;
  const clean = validateSeedRecord({...stored,private:'discard'}, {remote:true});
  assert.equal('private' in clean, false);
  assert.equal(clean.rows[0].participants, null);
  for (const sheet of seedInstructors.sheets) {
    const view = seedSheetView(sheet, clean);
    assert.equal(view.rows[0][1], null);
    assert.equal(view.rows.at(-1)[1], null);
    assert.equal(view.rows.at(-1)[6], 0);
  }
  assert.equal(seedSheetView(seedInstructors.sheets[0], clean).summary[0][1], null);
  assert.equal(clean.rows[1].notes, 'First line\nSecond line');
  for (const value of [-1,1.5,1000001,'12',NaN,Infinity]) {
    const invalid = initialSeedRecord(); invalid.rows[0].participants = value;
    assert.throws(() => validateSeedRecord(invalid), /INVALID_SEED_DATA/);
  }
  for (const patch of [{id:'../tasks'}, {rows:{}}, {revision:'../../x'}]) assert.throws(() => validateSeedRecord({...initialSeedRecord(),...patch}));
  const duplicate = initialSeedRecord(); duplicate.rows[1].id = duplicate.rows[0].id;
  assert.throws(() => validateSeedRecord(duplicate));
  for (const patch of [{department:' '},{notes:'x'.repeat(2001)}]) {
    const invalid = initialSeedRecord(); Object.assign(invalid.rows[0],patch);
    assert.throws(() => validateSeedRecord(invalid));
  }
});

test('empty records survive Firebase omitted arrays and do not restore deleted departments', () => {
  const empty = validateSeedRecord({id:'bu3',rows:[],revision:null});
  const firebase = remote(empty); delete firebase.rows;
  const restored = validateSeedRecord(firebase,{remote:true});
  assert.deepEqual(restored.rows,[]);
  assert.deepEqual(seedTotals(restored.rows),[0,0,0,0,0,0]);
  for (const sheet of seedInstructors.sheets) {
    const view = seedSheetView(sheet,restored);
    assert.equal(view.rows.length,1);
    assert.deepEqual(view.rows[0].slice(1,7),[0,0,0,0,0,0]);
  }
  assert.throws(()=>validateSeedRecord({id:'bu3',revision:null}),/INVALID_SEED_DATA/);
});

test('live additions and deletions persist across independent clients, including deleting the last row', async () => {
  const database = memoryDatabase();
  const handler = createSeedInstructorHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database});
  const call = async (method,body) => {
    const res=response(); await handler(request(method,body),res);
    if(res.statusCode>=400)throw Object.assign(new Error(res.body.code),{code:res.body.code});
    return res.body.record;
  };
  const make = () => {
    const store=new SeedInstructorStore({fetchRecord:()=>call('GET'),saveRecord:record=>call('PUT',record),authenticated:()=>true});
    store.configure({mode:'live'});return store;
  };
  const a=make();await a.load();
  const input=a.current();const row={...input.rows[0],id:'new-department',department:'New department',notes:'New notes'};
  input.rows.push(row);await a.save(input);
  const b=make();await b.load();assert.deepEqual(b.current().rows.at(-1),row);
  const deleteAll=structuredClone(b.current());deleteAll.rows=[];await b.save(deleteAll);
  await assert.rejects(a.save(a.current()),/SEED_CONFLICT/);
  const c=make();await c.load();assert.deepEqual(c.current().rows,[]);
  const addAgain=structuredClone(c.current());addAgain.rows.push(row);await c.save(addAgain);
  await b.load({refresh:true});assert.deepEqual(b.current().rows,[row]);
});

test('authenticated API and two live clients persist all fields, survive reload, and reject stale and simultaneous writes', async () => {
  const database = memoryDatabase();
  const handler = createSeedInstructorHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database});
  const call = async (method, body) => {
    const res = response(); await handler(request(method,body),res);
    if(res.statusCode >= 400)throw Object.assign(new Error(res.body.code),{code:res.body.code});
    return res.body.record;
  };
  const client = () => {
    const store = new SeedInstructorStore({fetchRecord:()=>call('GET'),saveRecord:record=>call('PUT',record),authenticated:()=>true,storage:()=>{throw new Error('Live data must never access browser storage');}});
    store.configure({mode:'live'}); return store;
  };
  const a = client(), b = client();
  await Promise.all([a.load(),b.load()]);
  const input = a.current();
  input.rows[0] = {...input.rows[0],department:'Updated department',participants:40,juniorInProgress:0,juniorCompleted:40,intermediateInProgress:null,intermediateCompleted:4,resigned:1,notes:'Saved notes\nSecond line'};
  const saved = await a.save(input);
  assert.ok(saved.revision);
  await assert.rejects(b.save(b.current()), /SEED_CONFLICT/);
  await b.load({refresh:true});
  assert.deepEqual(b.current(),saved);
  const reload = client(); await reload.load(); assert.deepEqual(reload.current(),saved);
  const concurrent = await Promise.allSettled([a.save(saved),b.save(saved)]);
  assert.equal(concurrent.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(concurrent.filter(result=>result.status==='rejected').length,1);
  const after = client(); await after.load();
  assert.deepEqual(after.current().rows[0],input.rows[0]);
});

test('seed endpoint authenticates before access, validates writes, limits bodies and hides unexpected errors', async () => {
  let accessed = false;
  const denied = createSeedInstructorHandler({env:{DATA_MODE:'live'},requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');},database:{get(){accessed=true;}}});
  for (const method of ['GET','PUT']) {
    const res = response(); await denied(request(method,initialSeedRecord()),res);
    assert.equal(res.statusCode,401); assert.equal(accessed,false);
    assert.equal(res.headers['Cache-Control'],'private, no-store');
  }
  const handler = createSeedInstructorHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:memoryDatabase()});
  for (const [body, code] of [[{id:'bad'},400],['{broken',400],[{...initialSeedRecord(),extra:'x'.repeat(70000)},413]]) {
    const res = response(); await handler(request('PUT',body),res); assert.equal(res.statusCode,code);
  }
  const wrongType = response(); await handler({method:'PUT',headers:{},body:initialSeedRecord()},wrongType); assert.equal(wrongType.statusCode,415);
  const broken = createSeedInstructorHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:{get(){throw new Error('private database credential');}}});
  const res = response(); await broken(request('GET'),res);
  assert.deepEqual(res.body,{code:'SEED_UNAVAILABLE'});
  const disabled = response(); await createSeedInstructorHandler({env:{DATA_MODE:'demo'}})(request('GET'),disabled); assert.equal(disabled.statusCode,503);
});

test('Firebase storage is confined to the seed path and conditional writes prevent lost updates', async () => {
  const calls = [];
  const record = remote(initialSeedRecord());
  let conflict = false;
  const database = createSeedInstructorDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com'}, {
    accessToken:async()=>'server-token',
    fetch:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(record),{status:conflict?412:200,headers:{etag:'etag-1'}});},
  });
  const previous = await database.get(); await database.put(record,previous.etag);
  assert.equal(calls[0].url,'https://example.firebaseio.com/vnhr/seedInstructors/bu3.json');
  assert.equal(calls[0].options.headers.Authorization,'Bearer server-token');
  assert.equal(calls[0].options.headers['X-Firebase-ETag'],'true');
  assert.equal(calls[1].options.headers['If-Match'],'etag-1');
  assert.deepEqual(JSON.parse(calls[1].options.body),record);
  conflict = true; await assert.rejects(database.put(record,'old'),/SEED_CONFLICT/);
});

test('demo storage saves all edits across reopening; failed writes and corrupt data never report success', async () => {
  const values = new Map(); let fail = false;
  const storage = {getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');values.set(key,value);}};
  const make = () => new SeedInstructorStore({storage:()=>storage});
  const store = make(); await store.load();
  const input = store.current(); input.rows[0].notes = 'Keep this'; input.rows[0].participants = 0;
  const saved = await store.save(input);
  const reopened = make(); await reopened.load(); assert.deepEqual(reopened.current(),saved);
  fail = true; const changed = structuredClone(saved); changed.rows[0].participants = 50;
  await assert.rejects(store.save(changed)); assert.deepEqual(store.current(),saved);
  assert.notEqual(store.error,'');
  values.set(seedDemoKey,'corrupt');
  await reopened.load({refresh:true}); assert.equal(reopened.status,'error'); assert.deepEqual(reopened.current(),saved);
  assert.equal(values.get(seedDemoKey),'corrupt');
});

test('load failures keep the last saved live data and logout discards late reads and saves', async () => {
  let fail = false; let complete;
  const stored = remote(initialSeedRecord());
  const store = new SeedInstructorStore({authenticated:()=>true,fetchRecord:async()=>{if(fail)throw new Error('NETWORK');return stored;},saveRecord:()=>new Promise(resolve=>{complete=resolve;})});
  store.configure({mode:'live'}); await store.load(); fail = true; await store.load({refresh:true});
  assert.deepEqual(store.current(),stored); assert.equal(store.error,'NETWORK');
  store.status='ready'; const pending = store.save(store.current()); store.clear(); complete(stored); await pending;
  assert.equal(store.record,null); assert.equal(store.loaded,false);
  store.fetchRecord = () => new Promise(resolve=>{complete=resolve;});
  const read = store.load(); await tick(); store.clear(); complete(stored); await read;
  assert.equal(store.record,null); assert.equal(store.loaded,false);
  let called = false; store.authenticated=()=>false; store.fetchRecord=async()=>{called=true;}; await store.load(); assert.equal(called,false);
});

function enableDialogs(document, DOMEvent) {
  const create = document.createElement.bind(document);
  document.createElement = (name, ...args) => {
    const element = create(name,...args);
    if (name === 'dialog') {
      Object.defineProperty(element,'open',{get:()=>element.hasAttribute('open')});
      element.showModal = () => element.setAttribute('open','');
      element.close = () => {if(element.open){element.removeAttribute('open');element.dispatchEvent(new DOMEvent('close'));}};
    }
    return element;
  };
}

test('both tabs edit and persist values, notes and names; totals update, failed drafts survive refresh and locale changes', async () => {
  const originalDocument = globalThis.document, originalStorage = globalThis.localStorage, locale = getLocale();
  const values = new Map(); let fail = false;
  const {document,Event:DOMEvent} = parseHTML('<html><body><div id="view"></div></body></html>').window;
  globalThis.document = document;
  globalThis.localStorage = {getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');values.set(key,value);}};
  enableDialogs(document,DOMEvent);
  const render = () => {document.querySelector('#view').innerHTML=renderSeedInstructors();bindSeedInstructors(document);};
  const fill = (name,value) => {const field=document.querySelector(`#seed-editor [name="${name}"]`);field.value=String(value);field.dispatchEvent(new DOMEvent('input',{bubbles:true}));};
  const submit = () => document.querySelector('[data-seed-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    configureSeedInstructors({mode:'demo'}); render(); await seedInstructorStore.load();
    document.querySelector('#seed-panel-bu3 [data-seed-edit]').click();
    fill('department','<script>New department</script>');fill('participants',40);fill('juniorInProgress',0);fill('juniorCompleted',40);fill('notes','Changed notes\nSecond line');
    submit(); await tick();
    assert.equal(document.querySelector('#seed-editor').open,false);
    assert.match(document.querySelector('[role="status"]').textContent,/种子教官数据已保存/);
    assert.equal(document.querySelector('#seed-panel-bu3 tbody th').textContent,'<script>New department</script>');
    assert.equal(document.querySelector('#seed-panel-bu3 script'),null);
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'221');
    assert.equal(document.querySelector('.seed-stat strong').textContent.startsWith('221'),true);
    document.querySelector('#seed-tab-departments').click();
    assert.equal(document.querySelector('#seed-panel-departments tbody .seed-notes').textContent,'Changed notes\nSecond line');
    document.querySelector('#seed-panel-departments [data-seed-edit]').click();
    assert.equal(document.querySelector('[name="participants"]').value,'40');
    fill('participants','');fill('notes','Retry notes');fail=true;submit();await tick();
    assert.equal(document.querySelector('#seed-editor').open,true);
    assert.equal(document.querySelector('[name="notes"]').value,'Retry notes');
    assert.equal(document.querySelector('[data-seed-error]').hidden,false);
    const form = document.querySelector('[data-seed-form]'); await seedInstructorStore.load({refresh:true});
    assert.equal(document.querySelector('[data-seed-form]'),form);
    setLocale('vi-VN');render();localize(document);
    assert.equal(document.querySelector('[name="notes"]').value,'Retry notes');
    assert.match(document.querySelector('#seed-editor').textContent,/Lưu bản ghi/);
    fail=false;submit();await tick();
    assert.equal(document.querySelector('#seed-panel-departments tfoot td').textContent,'—');
    configureSeedInstructors({mode:'demo'});render();await seedInstructorStore.load();
    assert.equal(seedInstructorStore.current().rows[0].participants,null);
    assert.equal(seedInstructorStore.current().rows[0].notes,'Retry notes');
    document.querySelector('#seed-panel-departments [data-seed-edit]').click();
    closeSeedInstructorEditor('training');assert.equal(document.querySelector('#seed-editor').open,true);
    clearSeedInstructors();assert.equal(document.querySelector('#seed-editor').open,false);assert.equal(seedInstructorStore.record,null);
  } finally {
    closeSeedInstructorEditor(); globalThis.document=originalDocument;globalThis.localStorage=originalStorage;setLocale(locale);seedInstructorStore.clear();
  }
});

test('UI creates, edits, cancels and deletes departments in both tabs; failed deletions retain the row and can retry', async () => {
  const originalDocument=globalThis.document,originalStorage=globalThis.localStorage,locale=getLocale();
  const values=new Map();let fail=false;
  const {document,Event:DOMEvent}=parseHTML('<html><body><div id="view"></div></body></html>').window;
  globalThis.document=document;
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');values.set(key,value);}};
  enableDialogs(document,DOMEvent);
  const render=()=>{document.querySelector('#view').innerHTML=renderSeedInstructors();bindSeedInstructors(document);};
  const fill=(name,value)=>{const field=document.querySelector(`#seed-editor [name="${name}"]`);field.value=String(value);field.dispatchEvent(new DOMEvent('input',{bubbles:true}));};
  const submit=()=>document.querySelector('[data-seed-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    setLocale('vi-VN');configureSeedInstructors({mode:'demo'});render();await seedInstructorStore.load();
    document.querySelector('[data-seed-new]').click();
    fill('department','Canceled new row');document.querySelector('[data-seed-cancel]').click();
    assert.equal(seedInstructorStore.current().rows.length,6);assert.equal(values.has(seedDemoKey),false);
    document.querySelector('[data-seed-new]').click();
    assert.match(document.querySelector('#seed-editor-title').textContent,/Thêm bộ phận/);
    const name='<img src=x onerror=alert(1)>New department';
    fill('department',name);fill('participants',10);fill('juniorInProgress',0);fill('juniorCompleted',10);fill('intermediateInProgress',0);fill('intermediateCompleted',0);fill('resigned',0);fill('notes','Added notes\nMore notes');
    submit();await tick();
    const id=seedInstructorStore.current().rows.at(-1).id;
    assert.equal(seedInstructorStore.current().rows.length,7);
    assert.equal(document.querySelector('#seed-panel-bu3 tbody tr:last-child th').textContent,name);
    assert.equal(document.querySelector('#seed-panel-bu3 tbody img'),null);
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'229');
    document.querySelector('#seed-tab-departments').click();
    assert.equal(document.querySelector('#seed-panel-departments tbody tr:last-child .seed-notes').textContent,'Added notes\nMore notes');
    document.querySelector(`#seed-panel-departments [data-seed-edit="${id}"]`).click();fill('participants',11);submit();await tick();
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'230');
    document.querySelector(`#seed-panel-departments [data-seed-delete="${id}"]`).click();
    assert.match(document.querySelector('#seed-editor-title').textContent,/Xóa bộ phận/);
    assert.equal(document.querySelector('#seed-editor [data-user-content]').textContent,name);
    document.querySelector('[data-seed-cancel]').click();assert.equal(seedInstructorStore.current().rows.length,7);
    document.querySelector(`#seed-panel-departments [data-seed-delete="${id}"]`).click();
    fail=true;submit();await tick();
    assert.equal(document.querySelector('#seed-editor').open,true);assert.equal(seedInstructorStore.current().rows.length,7);
    assert.equal(document.querySelector('[data-seed-error]').hidden,false);
    fail=false;submit();await tick();assert.equal(seedInstructorStore.current().rows.length,6);
    assert.equal(document.querySelector(`#seed-panel-bu3 [data-seed-edit="${id}"]`),null);
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'219');
    configureSeedInstructors({mode:'demo'});render();await seedInstructorStore.load();
    assert.equal(seedInstructorStore.current().rows.some(row=>row.id===id),false);
    const single=structuredClone(seedInstructorStore.current());single.rows=single.rows.slice(0,1);await seedInstructorStore.save(single);
    document.querySelector('#seed-panel-departments [data-seed-delete]').click();submit();await tick();
    assert.deepEqual(seedInstructorStore.current().rows,[]);
    configureSeedInstructors({mode:'demo'});render();await seedInstructorStore.load();
    assert.deepEqual(seedInstructorStore.current().rows,[]);
    assert.equal(document.querySelectorAll('[data-seed-edit]').length,0);
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'0');
    document.querySelector('[data-seed-new]').click();fill('department','First after empty');submit();await tick();
    assert.equal(seedInstructorStore.current().rows.length,1);
    assert.equal(seedInstructorStore.current().rows[0].participants,null);
    assert.equal(document.querySelector('#seed-panel-bu3 tfoot td').textContent,'—');
  } finally {
    closeSeedInstructorEditor();globalThis.document=originalDocument;globalThis.localStorage=originalStorage;setLocale(locale);seedInstructorStore.clear();
  }
});
