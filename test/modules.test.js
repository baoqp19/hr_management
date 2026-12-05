import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { validateModuleEntry } from '../js/module-model.js';
import { ModuleStore, moduleStore } from '../js/module-store.js';
import { renderBasicModule, bindBasicModule, configureBasicModules, clearBasicModules, closeBasicModuleEditor } from '../js/modules.js';
import { renderDashboard } from '../js/dashboard.js';
import { createModuleHandler, createModuleDatabase } from '../server/module-handler.js';
import { HttpError } from '../server/auth.js';
import { setLocale, localize } from '../js/i18n.js';

const input = (module='training') => ({id:`entry-${module}`, module, title:'Plan', type:'Workshop', owner:'HR', date:'2026-12-05', count:0, status:'待开展', revision:null});
const remote = row => ({...row, revision:'revision-1', updatedAt:'2026-12-04T00:00:00Z'});
const response = () => ({headers:{}, setHeader(key,value){this.headers[key]=value;}, status(code){this.statusCode=code;return this;}, json(body){this.body=body;return this;}});
const request = (method,body) => ({method, headers:{'content-type':'application/json'}, body});
const tick = () => new Promise(resolve=>setImmediate(resolve));
function memoryDatabase() {
  const rows = new Map();
  return {rows, async list(){return [...rows.values()];},
    async get(id){return {entry:structuredClone(rows.get(id) || null), etag:rows.get(id)?.revision || 'null'};},
    async put(entry,etag){if ((rows.get(entry.id)?.revision || 'null') !== etag) throw new HttpError(409,'MODULE_CONFLICT'); rows.set(entry.id,structuredClone(entry));}};
}

test('module entries validate real dates, required text, status and nonnegative counts, preserving zero and blanks', () => {
  const clean = validateModuleEntry({...input(), title:' Plan ', extra:'private'});
  assert.equal(clean.title,'Plan'); assert.equal(clean.count,0); assert.equal('extra' in clean,false);
  assert.equal(validateModuleEntry({...input(), count:null}).count,null);
  assert.equal(validateModuleEntry(input('relations')).count,null);
  for (const patch of [{id:'../entry'}, {module:'tasks'}, {title:' '}, {owner:''}, {type:''}, {date:'2026-02-30'}, {status:'unknown'}, {count:-1}, {count:1.5}, {count:'2'}]) {
    assert.throws(()=>validateModuleEntry({...input(),...patch}), /INVALID_MODULE_ENTRY/);
  }
});

test('training completion dates are optional for legacy records and validate calendar dates', () => {
  for (const completionDate of [undefined, null, '']) {
    assert.equal(validateModuleEntry({...input(), completionDate}).completionDate, null);
  }
  assert.equal(validateModuleEntry({...input(), completionDate:'2026-12-08'}).completionDate, '2026-12-08');
  assert.equal(validateModuleEntry({...input(), completionDate:'2028-02-29'}).completionDate, '2028-02-29');
  for (const completionDate of ['2026-02-30', '2026-02-29', '2026-13-01', '08/12/2026', 20261208]) {
    assert.throws(() => validateModuleEntry({...input(), completionDate}), /INVALID_MODULE_ENTRY/);
  }
  assert.equal('completionDate' in validateModuleEntry({...input('relations'), completionDate:'2026-12-08'}), false);
});

test('module API authorizes before access, rejects invalid writes and sanitizes unexpected failures', async () => {
  const denied = createModuleHandler({env:{DATA_MODE:'live'}, requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');}, database:{list(){assert.fail('unauthorized access');}}});
  const res=response(); await denied(request('GET'),res); assert.equal(res.statusCode,401);
  const allowed = createModuleHandler({env:{DATA_MODE:'live'}, requireUser:async()=>{}, database:{get(){assert.fail('invalid write');},list(){throw Error('PRIVATE_DETAILS');}}});
  const invalid=response(); await allowed(request('PUT',{...input(),date:'bad'}),invalid); assert.equal(invalid.statusCode,400);
  const failed=response(); await allowed(request('GET'),failed); assert.deepEqual(failed.body,{code:'MODULE_UNAVAILABLE'});
});

test('both modules persist across clients and protect revisions, module identity and concurrent conditional writes', async () => {
  const database=memoryDatabase();
  const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  for (const module of ['training','relations']) {
    const created=response(); await handler(request('PUT',input(module)),created); assert.equal(created.statusCode,201);
    const stale=response(); await handler(request('PUT',input(module)),stale); assert.equal(stale.statusCode,409);
    const entry={...created.body.entry,title:'Updated',status:'已完成'};
    const switched=response(); await handler(request('PUT',{...entry,module:module==='training'?'relations':'training'}),switched); assert.equal(switched.statusCode,409);
    const writes=await Promise.all([0,1].map(async()=>{const result=response();await handler(request('PUT',entry),result);return result.statusCode;}));
    assert.deepEqual(writes.sort(),[200,409]);
  }
  const read=response(); await handler(request('GET'),read);
  assert.equal(read.body.entries.length,2); assert.ok(read.body.entries.every(row=>row.title==='Updated' && row.status==='已完成'));
});

test('module database confines writes to the private entry path with ETag preconditions', async () => {
  const calls=[];
  const db=createModuleDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com/'},{accessToken:async()=>'private-token',fetch:async(url,options)=>{calls.push({url,options});return new Response('null',{headers:{etag:'version-1'}});}});
  await db.get('entry-training'); await db.put(remote(input()),'version-1');
  assert.ok(calls.every(call=>call.url==='https://example.firebaseio.com/vnhr/moduleEntries/entry-training.json'));
  assert.equal(calls[1].options.headers.Authorization,'Bearer private-token');
  assert.equal(calls[1].options.headers['If-Match'],'version-1');
});

test('module store retains demo edits on reload, reports failed persistence and discards reads after logout', async () => {
  let stored=null;
  const storage=()=>({getItem:()=>stored,setItem:(_key,value)=>{stored=value;}});
  const store=new ModuleStore({storage}); await store.load();
  const saved=await store.save({...input(),title:'Saved'});
  const second=new ModuleStore({storage}); await second.load(); assert.equal(second.rows('training').find(row=>row.id===saved.id).title,'Saved');
  const completed=await second.save({...saved, completionDate:'2026-12-08'});
  const reloaded=new ModuleStore({storage}); await reloaded.load();
  assert.equal(reloaded.rows('training').find(row=>row.id===saved.id).completionDate,'2026-12-08');
  await reloaded.save({...completed, completionDate:''}); await second.load({refresh:true});
  assert.equal(second.rows('training').find(row=>row.id===saved.id).completionDate,null);
  second.storage=()=>({getItem:()=>stored,setItem(){throw Error('Disk full');}});
  await assert.rejects(second.save({...saved,title:'Unsaved'})); assert.equal(second.rows('training').find(row=>row.id===saved.id).title,'Saved');
  let resolveRead, authenticated=false, calls=0;
  const live=new ModuleStore({authenticated:()=>authenticated,fetchEntries:()=>{calls++;return new Promise(resolve=>{resolveRead=resolve;});},storage:()=>{assert.fail('live must not use browser data');}});
  live.configure({mode:'live'}); await live.load(); assert.equal(calls,0);
  authenticated=true; const read=live.load(); await Promise.resolve(); live.clear(); resolveRead([remote(input())]); await read;
  assert.deepEqual(live.entries,[]); assert.equal(live.loaded,false);
});

function dialogs(document, DOMEvent) {
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{
    const element=create(name,...args);
    if(name==='dialog') {
      Object.defineProperty(element,'open',{get:()=>element.hasAttribute('open')});
      element.showModal=()=>element.setAttribute('open','');
      element.close=()=>{if(element.open){element.removeAttribute('open');element.dispatchEvent(new DOMEvent('close'));}};
    }
    return element;
  };
}

test('both module editors save and reload shared records, retain failed drafts, update dashboard counts and localize', async () => {
  const oldDocument=globalThis.document;
  const original={fetchEntries:moduleStore.fetchEntries,saveEntry:moduleStore.saveEntry,authenticated:moduleStore.authenticated};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  dialogs(document,DOMEvent); globalThis.document=document;
  const database=memoryDatabase(); const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  let failNext=false, page='training';
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=300)throw Error(res.body.code);return res.body;};
  Object.assign(moduleStore,{authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries,saveEntry:async entry=>{if(failNext){failNext=false;throw Error('Network failed');}return(await call('PUT',entry)).entry;}});
  const render=()=>{document.querySelector('main').innerHTML=renderBasicModule(page);bindBasicModule(page);};
  const fill=(name,value)=>{
    const field=document.querySelector(`[data-module-form] [name="${name}"]`);
    if(name==='status')field.querySelector(`[value="${value}"]`).selected=true; else field.value=value;
    field.dispatchEvent(new DOMEvent('input',{bubbles:true}));
  };
  const submit=()=>document.querySelector('[data-module-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    configureBasicModules({mode:'live'}); await moduleStore.load(); moduleStore.addEventListener('change',render); render();
    for(const module of ['training','relations']) {
      page=module; closeBasicModuleEditor(page); render();
      document.querySelector('[data-module-new]').click();
      fill('title','<img src=x onerror=alert(1)>'); fill('type','Category'); fill('owner','HR'); fill('date','2026-12-05');
      if(module==='training') {
        fill('count','0');
        assert.equal(document.querySelector('[name="completionDate"]').hasAttribute('required'),false);
        fill('completionDate','2026-12-08');
      } else assert.equal(document.querySelector('[name="completionDate"]'),null);
      fill('status','已完成'); submit(); await tick();
      assert.equal(document.querySelector('#module-editor').open,false);
      assert.equal(document.querySelectorAll('.basic-module-table tbody tr').length,1);
      assert.equal(document.querySelectorAll('img').length,0);
      const entry=moduleStore.rows(module)[0];
      if(module==='training') {
        assert.equal(entry.completionDate,'2026-12-08');
        const table=document.querySelector('.basic-module-table');
        assert.equal(table.querySelectorAll('thead th')[5].textContent,'完成日期');
        assert.equal(table.querySelectorAll('tbody td')[5].textContent,'2026/12/08');
      }
      document.querySelector(`[data-module-edit="${entry.id}"]`).click();
      if(module==='training')assert.equal(document.querySelector('[name="completionDate"]').value,'2026-12-08');
      fill('title',`Updated ${module}`); failNext=true; submit(); await tick();
      assert.equal(document.querySelector('#module-editor').open,true);
      assert.equal(document.querySelector('[name="title"]').value,`Updated ${module}`);
      if(module==='training')assert.equal(document.querySelector('[name="completionDate"]').value,'2026-12-08');
      assert.equal(document.querySelector('[data-module-error]').hidden,false);
      const form=document.querySelector('[data-module-form]');
      await moduleStore.load({refresh:true}); assert.equal(document.querySelector('[data-module-form]'),form);
      submit(); await tick(); await moduleStore.load({refresh:true});
      assert.equal(moduleStore.rows(module)[0].title,`Updated ${module}`);
      if(module==='training')assert.equal(moduleStore.rows(module)[0].completionDate,'2026-12-08');
      setLocale('vi-VN'); render(); document.querySelector('[data-module-edit]').click();
      localize(document.querySelector('#module-editor')); assert.match(document.querySelector('#module-editor').textContent,/Lưu bản ghi/);
      if(module==='training') {
        assert.match(document.querySelector('#module-editor').textContent,/Ngày hoàn thành/);
        assert.equal(document.querySelectorAll('.basic-module-table thead th')[5].textContent,'Ngày hoàn thành');
      }
      closeBasicModuleEditor(); setLocale('zh-CN');
    }
    const dashboard=parseHTML(`<html><body>${renderDashboard({mode:'live',get:()=>({status:'success',data:null})})}</body></html>`).document;
    for(const module of ['training','relations'])assert.deepEqual([...dashboard.querySelectorAll(`a[href="#${module}"] .module-data strong`)].map(node=>node.textContent),['1','1']);
    clearBasicModules(); assert.equal(document.querySelector('#module-editor').open,false); assert.deepEqual(moduleStore.entries,[]);
  } finally {
    moduleStore.removeEventListener('change',render); document.body.innerHTML=''; clearBasicModules(); Object.assign(moduleStore,original); setLocale('zh-CN');
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});
