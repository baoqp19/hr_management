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
import { maxModuleBodyBytes, maxModulePhotoBytes, validateModulePhotos, prepareModulePhoto } from '../js/module-photos.js';
import { deflateSync } from 'node:zlib';

const input = (module='training') => ({id:`entry-${module}`, module, title:'Plan', type:'Workshop', owner:'HR', date:'2026-12-05', count:0, status:'待开展', revision:null});
const remote = row => ({...row, revision:'revision-1', updatedAt:'2026-12-04T00:00:00Z'});
const response = () => ({headers:{}, setHeader(key,value){this.headers[key]=value;}, status(code){this.statusCode=code;return this;}, json(body){this.body=body;return this;}});
const request = (method,body) => ({method, headers:{'content-type':'application/json'}, body});
const tick = () => new Promise(resolve=>setImmediate(resolve));
const tinyPhoto = {id:'photo-1',name:'Activity.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkWsAAAAASUVORK5CYII='};
function memoryDatabase() {
  const rows = new Map();
  return {rows, async list(){return [...rows.values()];},
    async get(id){return {entry:structuredClone(rows.get(id) || null), etag:rows.get(id)?.revision || 'null'};},
    async put(entry,etag){if ((rows.get(entry.id)?.revision || 'null') !== etag) throw new HttpError(409,'MODULE_CONFLICT'); rows.set(entry.id,structuredClone(entry));},
    async remove(id,etag){if ((rows.get(id)?.revision || 'null') !== etag) throw new HttpError(409,'MODULE_CONFLICT'); rows.delete(id);}};
}

test('module entries validate real dates, required text, status and nonnegative counts, preserving zero and blanks', () => {
  const clean = validateModuleEntry({...input(), title:' Plan ', extra:'private'});
  assert.equal(clean.title,'Plan'); assert.equal(clean.count,0); assert.equal('extra' in clean,false);
  assert.equal(validateModuleEntry({...input(), count:null}).count,null);
  assert.equal(validateModuleEntry(input('relations')).count,0);
  assert.equal(validateModuleEntry({...input('relations'),count:125}).count,125);
  assert.equal(validateModuleEntry({...input('relations'),count:undefined}).count,null);
  for(const count of [-1,1.5,'2',1000001]) {
    assert.throws(()=>validateModuleEntry({...input('relations'),count}),/INVALID_MODULE_ENTRY/);
  }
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
  assert.equal(validateModuleEntry({...input('relations'), completionDate:'2026-12-08'}).completionDate,'2026-12-08');
  assert.throws(()=>validateModuleEntry({...input('relations'),completionDate:'2026-02-30'}),/INVALID_MODULE_ENTRY/);
});

test('training no longer requires a plan date, while legacy plan dates and relation dates keep their meaning', () => {
  for(const date of [undefined,null,''])assert.equal(validateModuleEntry({...input(),date}).date,null);
  assert.equal(validateModuleEntry(input()).date,'2026-12-05');
  for(const date of [undefined,null,'',0,false])assert.throws(()=>validateModuleEntry({...input('relations'),date}),/INVALID_MODULE_ENTRY/);
  for(const date of [0,false])assert.throws(()=>validateModuleEntry({...input(),date}),/INVALID_MODULE_ENTRY/);
});

test('relation sections enforce consultation types, preserve legacy fields and keep case completion notes', () => {
  const legacy=validateModuleEntry(input('relations'));
  assert.equal(legacy.relationSection,'activities');assert.equal(legacy.type,'Workshop');assert.equal(legacy.completionNotes,'');
  assert.equal(validateModuleEntry({...input('relations'),type:'咨询'}).relationSection,'cases');
  for(const type of ['咨询','异常']) {
    const entry=validateModuleEntry({...input('relations'),relationSection:'cases',type,completionNotes:'  Done\nFollow-up  '});
    assert.equal(entry.type,type);assert.equal(entry.completionNotes,'Done\nFollow-up');
  }
  assert.equal(validateModuleEntry({...input('relations'),relationSection:'activities',type:''}).type,'员工活动');
  for(const patch of [{relationSection:'unknown'},{relationSection:'cases',type:'Other'},{completionNotes:10},{completionNotes:'x'.repeat(2001)}]) {
    assert.throws(()=>validateModuleEntry({...input('relations'),...patch}),/INVALID_MODULE_ENTRY/);
  }
});

test('activity photos accept bounded raster data only, sanitize fields and retain empty legacy collections', async () => {
  assert.deepEqual(validateModuleEntry(input()).photos,[]);
  assert.deepEqual(validateModulePhotos(null),[]);
  assert.deepEqual(validateModulePhotos([{...tinyPhoto,private:'never return'}]),[tinyPhoto]);
  const invalid = [
    {...tinyPhoto,id:'../photo'}, {...tinyPhoto,name:' '}, {...tinyPhoto,name:'x'.repeat(121)},
    {...tinyPhoto,dataUrl:'https://example.com/private-image.png'},
    {...tinyPhoto,dataUrl:'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='},
    {...tinyPhoto,dataUrl:'data:image/png;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='},
    {...tinyPhoto,dataUrl:`data:image/png;base64,${Buffer.alloc(maxModulePhotoBytes+1).toString('base64')}`},
  ];
  for(const photo of invalid)assert.throws(()=>validateModulePhotos([photo]),/INVALID_MODULE_PHOTOS/);
  assert.throws(()=>validateModulePhotos([tinyPhoto,tinyPhoto]),/INVALID_MODULE_PHOTOS/);
  assert.throws(()=>validateModulePhotos(Array.from({length:5},(_,i)=>({...tinyPhoto,id:`photo-${i}`}))),/INVALID_MODULE_PHOTOS/);
  await assert.rejects(prepareModulePhoto({type:'image/svg+xml',size:100}),/MODULE_PHOTO_TYPE/);
  await assert.rejects(prepareModulePhoto({type:'image/png',size:16*1024*1024}),/MODULE_PHOTO_SIZE/);
});

// Generate a valid, noisy PNG so the API test exercises a real image above the former 8 KB body limit.
function largerPhoto() {
  const crc32 = bytes => {
    let crc=0xffffffff;
    for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    return (crc^0xffffffff)>>>0;
  };
  const chunk=(type,data)=>{
    const bytes=Buffer.concat([Buffer.from(type),data]);
    const result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length);bytes.copy(result,4);result.writeUInt32BE(crc32(bytes),data.length+8);return result;
  };
  const header=Buffer.alloc(13);header.writeUInt32BE(64);header.writeUInt32BE(64,4);header[8]=8;header[9]=2;
  const pixels=Buffer.alloc(64*(64*3+1));let seed=123456789;
  for(let i=0;i<pixels.length;i++) {seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;pixels[i]=i%193===0?0:seed&255;}
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
  return {...tinyPhoto,dataUrl:`data:image/png;base64,${png.toString('base64')}`};
}

test('photos and all record fields persist through API, independent clients, reloads and removal with revision protection', async () => {
  const database=memoryDatabase();
  const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=300)throw Error(res.body.code);return res.body;};
  const makeClient=()=>{
    const store=new ModuleStore({authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries,saveEntry:async entry=>(await call('PUT',entry)).entry,storage:()=>{assert.fail('live photos must use shared storage');}});
    store.configure({mode:'live'});return store;
  };
  const first=makeClient();await first.load();
  for(const module of ['training','relations']) {
    const entry={...input(module),status:'已完成',completionDate:'2026-12-05',photos:[largerPhoto()]};
    if(module==='training'){entry.date=null;entry.completionDate='2026-12-05';}
    assert.ok(Buffer.byteLength(JSON.stringify(entry))>8192);
    const saved=await first.save(entry);
    const second=makeClient();await second.load();
    assert.deepEqual(second.rows(module)[0],saved);
    const edited=await second.save({...saved,title:'Edited activity',photos:[]});
    await assert.rejects(first.save({...saved,title:'Stale photo write'}),/MODULE_CONFLICT/);
    await first.load({refresh:true});assert.deepEqual(first.rows(module)[0],edited);
    assert.deepEqual(first.rows(module)[0].photos,[]);
  }
  const rejected=response();await handler(request('PUT',{...input(),extra:'x'.repeat(maxModuleBodyBytes)}),rejected);
  assert.equal(rejected.statusCode,413);
  const badPhoto=response();await handler(request('PUT',{...input(),photos:[{...tinyPhoto,dataUrl:'javascript:alert(1)'}]}),badPhoto);
  assert.equal(badPhoto.statusCode,400);assert.equal(badPhoto.body.code,'INVALID_MODULE_PHOTOS');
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
  await db.get('entry-training'); await db.put(remote(input()),'version-1'); await db.remove('entry-training','version-1');
  assert.ok(calls.every(call=>call.url==='https://example.firebaseio.com/vnhr/moduleEntries/entry-training.json'));
  assert.equal(calls[1].options.headers.Authorization,'Bearer private-token');
  assert.equal(calls[1].options.headers['If-Match'],'version-1');
  assert.equal(calls[2].options.method,'DELETE');
  assert.equal(calls[2].options.headers['If-Match'],'version-1');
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

test('activity deletion confirms the selected title, cancels, retries failures and persists across clients', async () => {
  const oldDocument=globalThis.document;
  const original={fetchEntries:moduleStore.fetchEntries,deleteEntry:moduleStore.deleteEntry,authenticated:moduleStore.authenticated};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  dialogs(document,DOMEvent);globalThis.document=document;
  const database=memoryDatabase();
  const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=300)throw Error(res.body.code);return res.body;};
  const activity=(await call('PUT',{...input('relations'),title:'<img src=x onerror=alert(1)>',status:'已完成',photos:[tinyPhoto]})).entry;
  await call('PUT',{...input('relations'),id:'keep-case',relationSection:'cases',type:'咨询'});
  let deletes=0,failNext=false;
  Object.assign(moduleStore,{authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries,deleteEntry:async entry=>{
    deletes++;if(failNext){failNext=false;throw Error('NETWORK');}
    assert.deepEqual(Object.keys(entry).sort(),['id','module','revision']);
    return(await call('DELETE',entry)).id;
  }});
  const render=()=>{document.querySelector('main').innerHTML=renderBasicModule('relations');bindBasicModule('relations');};
  const submit=()=>document.querySelector('[data-module-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    configureBasicModules({mode:'live'});await moduleStore.load();moduleStore.addEventListener('change',render);render();
    assert.equal(document.querySelectorAll('[data-module-delete]').length,1);
    document.querySelector('[data-module-delete]').click();
    assert.equal(document.querySelector('#module-editor').open,true);
    assert.equal(document.querySelector('#module-editor strong').textContent,activity.title);
    assert.equal(document.querySelector('#module-editor img'),null);
    document.querySelector('[data-module-cancel]').click();assert.equal(deletes,0);
    assert.equal(moduleStore.rows('relations').length,2);
    document.querySelector('[data-module-delete]').click();failNext=true;submit();await tick();
    assert.equal(document.querySelector('#module-editor').open,true);
    assert.equal(document.querySelector('[data-module-error]').hidden,false);
    assert.equal(moduleStore.rows('relations').length,2);
    setLocale('vi-VN');render();
    assert.match(document.querySelector('#module-editor').textContent,/Xác nhận xóa/);
    submit();assert.equal(document.querySelector('[type="submit"]').disabled,true);
    submit();await tick();assert.equal(deletes,2);
    assert.equal(document.querySelector('#module-editor').open,false);
    assert.match(document.querySelector('main').textContent,/Đã xóa hoạt động/);
    await moduleStore.load({refresh:true});
    assert.equal(document.querySelectorAll('[data-module-delete]').length,0);
    assert.equal(document.querySelector('.relation-activities-table img'),null);
    const second=new ModuleStore({authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries});
    second.configure({mode:'live'});await second.load();
    assert.deepEqual(second.entries.map(row=>row.id),['keep-case']);
  } finally {
    moduleStore.removeEventListener('change',render);clearBasicModules();Object.assign(moduleStore,original);setLocale('zh-CN');
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});

test('module deletion protects authentication, identity, revisions and concurrent updates', async () => {
  const database=memoryDatabase();
  const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);return res;};
  const saved=(await call('PUT',input('relations'))).body.entry;
  for(const patch of [{id:'../entry'},{revision:null},{module:'other'}])assert.equal((await call('DELETE',{...saved,...patch})).statusCode,400);
  assert.equal((await call('DELETE',{...saved,module:'training'})).statusCode,409);
  const edited=(await call('PUT',{...saved,title:'Updated'})).body.entry;
  assert.equal((await call('DELETE',saved)).statusCode,409);
  const remove=database.remove;
  database.remove=async(id,etag)=>{await database.put({...edited,revision:'concurrent-update'},etag);await remove(id,etag);};
  assert.equal((await call('DELETE',edited)).statusCode,409);
  assert.equal(database.rows.size,1);
  const denied=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');},database:{get(){assert.fail('unauthorized delete');}}});
  const res=response();await denied(request('DELETE',saved),res);assert.equal(res.statusCode,401);
});

test('demo deletion persists without reseeding and retains entries when storage fails', async () => {
  let value=null,fail=false;
  const storage=()=>({getItem:()=>value,setItem:(key,next)=>{if(fail)throw Error('storage failed');value=next;}});
  const store=new ModuleStore({storage});await store.load();
  const activity=store.rows('relations').find(row=>row.relationSection==='activities');
  fail=true;await assert.rejects(store.remove(activity),/storage failed/);
  assert.ok(store.entries.some(row=>row.id===activity.id));
  fail=false;await store.remove(activity);
  const second=new ModuleStore({storage});await second.load();
  assert.equal(second.entries.some(row=>row.id===activity.id),false);
  await assert.rejects(second.remove(activity),/MODULE_CONFLICT/);
  for(const entry of [...second.entries])await second.remove(entry);
  await second.load({refresh:true});assert.deepEqual(second.entries,[]);
});

test('employee relations separates cases and activities, saves required fields across clients and preserves drafts when changing section', async () => {
  const oldDocument=globalThis.document;
  const original={fetchEntries:moduleStore.fetchEntries,saveEntry:moduleStore.saveEntry,authenticated:moduleStore.authenticated};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  dialogs(document,DOMEvent);globalThis.document=document;
  const database=memoryDatabase();const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=300)throw Error(res.body.code);return res.body;};
  let failNext=false;
  Object.assign(moduleStore,{authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries,saveEntry:async entry=>{if(failNext){failNext=false;throw Error('Network failed');}return(await call('PUT',entry)).entry;}});
  const render=()=>{document.querySelector('main').innerHTML=renderBasicModule('relations');bindBasicModule('relations');};
  const fill=(name,value)=>{
    const field=document.querySelector(`[data-module-form] [name="${name}"]`);
    if(field.tagName==='SELECT')field.querySelector(`[value="${value}"]`).selected=true;else field.value=value;
    field.dispatchEvent(new DOMEvent('input',{bubbles:true}));
  };
  const submit=()=>document.querySelector('[data-module-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    configureBasicModules({mode:'live'});await moduleStore.load();moduleStore.addEventListener('change',render);render();
    assert.equal(document.querySelectorAll('[data-relation-section]').length,2);
    assert.deepEqual([...document.querySelectorAll('.relation-cases-table th')].map(node=>node.textContent),['问题','日期','类型','DRI（负责人）','完成情况','操作']);
    assert.deepEqual([...document.querySelectorAll('.relation-activities-table th')].map(node=>node.textContent),['活动名称','负责人','人数','活动日期','状态','活动照片','操作']);
    document.querySelector('[data-module-new="cases"]').click();
    assert.deepEqual([...document.querySelectorAll('[name="type"] option')].map(node=>node.value),['咨询','异常']);
    assert.equal(document.querySelector('[data-module-photo-editor]').hidden,true);
    assert.equal(document.querySelector('[data-module-photo-files]').disabled,true);
    fill('title','<img src=x onerror=alert(1)>');fill('type','异常');fill('owner','DRI 1');fill('date','2026-12-05');fill('status','进行中');fill('completionNotes','Investigating\nNext action');
    failNext=true;submit();await tick();
    assert.equal(document.querySelector('#module-editor').open,true);
    assert.equal(document.querySelector('[name="completionNotes"]').value,'Investigating\nNext action');
    submit();await tick();await moduleStore.load({refresh:true});
    const savedCase=moduleStore.rows('relations')[0];
    assert.equal(savedCase.relationSection,'cases');assert.equal(savedCase.type,'异常');assert.equal(savedCase.owner,'DRI 1');assert.equal(savedCase.date,'2026-12-05');assert.equal(savedCase.status,'进行中');
    assert.match(document.querySelector('.relation-cases-table').textContent,/Investigating/);
    assert.equal(document.querySelectorAll('img').length,0);
    assert.equal(document.querySelectorAll('.relation-activities-table [data-module-edit]').length,0);
    document.querySelector('[data-module-new="activities"]').click();
    assert.equal(document.querySelector('[name="type"]'),null);
    assert.equal(document.querySelector('[name="completionNotes"]'),null);
    fill('title','Team activity');fill('owner','DRI 2');fill('date','2026-12-06');fill('count','125');
    assert.equal(document.querySelector('[data-module-photo-upload]').hidden,true);
    fill('status','已完成');assert.equal(document.querySelector('[data-module-photo-upload]').hidden,false);
    submit();await tick();await moduleStore.load({refresh:true});
    const activity=moduleStore.rows('relations').find(row=>row.relationSection==='activities');
    assert.equal(activity.count,125);
    assert.match(document.querySelector('.relation-activities-table').textContent,/125/);
    await moduleStore.save({...activity,photos:[tinyPhoto]});
    document.querySelector('.relation-activities-table [data-module-images]').click();
    assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,1);
    fill('relationSection','cases');
    assert.equal(document.querySelector('[name="title"]').value,'Team activity');
    assert.equal(document.querySelector('[name="owner"]').value,'DRI 2');
    assert.equal(document.querySelector('[name="date"]').value,'2026-12-06');
    assert.equal(document.querySelector('[data-module-photo-editor]').hidden,true);
    fill('type','异常');fill('completionNotes','Resolved');
    fill('relationSection','activities');assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,1);
    fill('relationSection','cases');assert.equal(document.querySelector('[name="type"]').value,'异常');assert.equal(document.querySelector('[name="completionNotes"]').value,'Resolved');
    submit();await tick();await moduleStore.load({refresh:true});
    const independent=new ModuleStore({authenticated:()=>true,fetchEntries:async()=>(await call('GET')).entries});
    independent.configure({mode:'live'});await independent.load();
    const moved=independent.rows('relations').find(row=>row.id===activity.id);
    assert.equal(moved.relationSection,'cases');assert.equal(moved.photos[0].dataUrl,tinyPhoto.dataUrl);assert.equal(moved.completionNotes,'Resolved');
    assert.equal(document.querySelectorAll('.relation-cases-table [data-module-edit]').length,2);
    assert.equal(document.querySelectorAll('.relation-activities-table [data-module-edit]').length,0);
    setLocale('vi-VN');render();localize(document.querySelector('main'));
    assert.match(document.querySelector('main').textContent,/Tư vấn và xử lý bất thường/);
    assert.match(document.querySelector('main').textContent,/Hoạt động quan hệ nhân viên/);
    document.querySelector('.relation-cases-table [data-module-edit]').click();
    assert.match(document.querySelector('#module-editor').textContent,/Tiến độ và kết quả xử lý/);
  } finally {
    moduleStore.removeEventListener('change',render);clearBasicModules();Object.assign(moduleStore,original);setLocale('zh-CN');
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});

test('completed activity editor uploads photos, retains failed drafts, removes on save, and discards late image work after logout', async () => {
  const previous={document:globalThis.document,FileReader:globalThis.FileReader,Image:globalThis.Image};
  const original={fetchEntries:moduleStore.fetchEntries,saveEntry:moduleStore.saveEntry,authenticated:moduleStore.authenticated};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  dialogs(document,DOMEvent);globalThis.document=document;
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{
    const element=create(name,...args);
    if(name==='canvas') {element.getContext=()=>({fillRect(){},drawImage(){}});element.toDataURL=()=>tinyPhoto.dataUrl;}
    return element;
  };
  let delayed=false,finishRead;
  globalThis.FileReader=class {
    readAsDataURL(){this.result=tinyPhoto.dataUrl;if(delayed)finishRead=()=>this.onload();else queueMicrotask(()=>this.onload());}
  };
  globalThis.Image=class {
    naturalWidth=640;naturalHeight=480;
    set src(value){queueMicrotask(()=>this.onload());}
  };
  const database=memoryDatabase();const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=300)throw Error(res.body.code);return res.body;};
  await call('PUT',{...input(),status:'已完成'});
  let failNext=false,authenticated=true;
  Object.assign(moduleStore,{authenticated:()=>authenticated,fetchEntries:async()=>(await call('GET')).entries,saveEntry:async entry=>{if(failNext){failNext=false;throw Error('Network failed');}return(await call('PUT',entry)).entry;}});
  const render=()=>{document.querySelector('main').innerHTML=renderBasicModule('training');bindBasicModule('training');};
  const selectFiles=files=>{
    const field=document.querySelector('[data-module-photo-files]');
    Object.defineProperty(field,'files',{value:files,configurable:true});
    field.dispatchEvent(new DOMEvent('change',{bubbles:true}));
  };
  const submit=()=>document.querySelector('[data-module-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  const file={name:'Activity.png',type:'image/png',size:500};
  try {
    configureBasicModules({mode:'live'});await moduleStore.load();moduleStore.addEventListener('change',render);render();
    document.querySelector('[data-module-images]').click();
    assert.equal(document.querySelector('[name="date"]'),null);
    selectFiles([file]);assert.equal(document.querySelector('[type="submit"]').disabled,true);
    await tick();assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,1);
    const image=document.querySelector('[data-module-photo-gallery] img').src;
    await moduleStore.load({refresh:true});assert.equal(document.querySelector('[data-module-photo-gallery] img').src,image);
    failNext=true;submit();await tick();
    assert.equal(document.querySelector('#module-editor').open,true);
    assert.equal(document.querySelector('[data-module-photo-gallery] img').src,image);
    assert.equal(document.querySelector('[data-module-error]').hidden,false);
    submit();await tick();await moduleStore.load({refresh:true});
    assert.equal(document.querySelector('#module-editor').open,false);
    assert.equal(document.querySelectorAll('.module-photo-cell img').length,1);
    assert.equal(moduleStore.rows('training')[0].date,'2026-12-05');
    assert.equal((await call('GET')).entries[0].photos[0].dataUrl,image);
    document.querySelector('[data-module-images]').click();
    selectFiles([file,file,file,file]);assert.match(document.querySelector('[data-module-error]').textContent,/4/);
    selectFiles([{...file,type:'image/svg+xml'}]);await tick();
    assert.match(document.querySelector('[data-module-error]').textContent,/JPG/);
    assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,1);
    const status=document.querySelector('[name="status"]');
    status.querySelector('[value="进行中"]').selected=true;status.dispatchEvent(new DOMEvent('input',{bubbles:true}));
    assert.equal(document.querySelector('[data-module-photo-upload]').hidden,true);
    assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,1);
    status.querySelector('[value="已完成"]').selected=true;status.dispatchEvent(new DOMEvent('input',{bubbles:true}));
    document.querySelector('[data-module-remove-photo]').click();
    assert.equal(document.querySelectorAll('[data-module-photo-gallery] img').length,0);
    document.querySelector('[data-module-cancel]').click();
    assert.equal(moduleStore.rows('training')[0].photos.length,1);
    document.querySelector('[data-module-images]').click();
    document.querySelector('[data-module-remove-photo]').click();submit();await tick();await moduleStore.load({refresh:true});
    assert.deepEqual(moduleStore.rows('training')[0].photos,[]);
    assert.equal(document.querySelector('.module-photo-cell img'),null);
    setLocale('vi-VN');render();document.querySelector('[data-module-images]').click();
    assert.match(document.querySelector('#module-editor').textContent,/Ảnh hoạt động/);
    delayed=true;selectFiles([file]);authenticated=false;clearBasicModules();finishRead();await tick();
    assert.equal(document.querySelector('#module-editor').open,false);assert.deepEqual(moduleStore.entries,[]);
  } finally {
    moduleStore.removeEventListener('change',render);clearBasicModules();Object.assign(moduleStore,original);setLocale('zh-CN');
    for(const [key,value] of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
  }
});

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
      document.querySelector(module==='relations' ? '[data-module-new="activities"]' : '[data-module-new]').click();
      fill('title','<img src=x onerror=alert(1)>'); if(module==='training')fill('type','Category'); fill('owner','HR');
      if(module==='relations')fill('date','2026-12-05');
      else assert.equal(document.querySelector('[name="date"]'),null);
      if(module==='training') {
        fill('count','0');
        assert.equal(document.querySelector('[name="completionDate"]').hasAttribute('required'),false);
        fill('completionDate','2026-12-08');
      } else {
        assert.equal(document.querySelector('[name="completionDate"]').hasAttribute('required'),false);
        fill('completionDate','2026-12-05');
      }
      fill('status','已完成'); submit(); await tick();
      assert.equal(document.querySelector('#module-editor').open,false);
      assert.equal(document.querySelectorAll('.basic-module-table [data-module-edit]').length,1);
      assert.equal(document.querySelectorAll('img').length,0);
      const entry=moduleStore.rows(module)[0];
      if(module==='training') {
        assert.equal(entry.completionDate,'2026-12-08');
        const table=document.querySelector('.basic-module-table');
        assert.equal(table.querySelectorAll('thead th')[4].textContent,'完成日期');
        assert.equal(table.querySelectorAll('tbody td')[4].textContent,'2026/12/08');
        assert.equal([...table.querySelectorAll('thead th')].some(node=>node.textContent==='计划日期'),false);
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
        assert.equal(document.querySelectorAll('.basic-module-table thead th')[4].textContent,'Ngày hoàn thành');
      }
      closeBasicModuleEditor(); setLocale('zh-CN');
    }
    const dashboard=parseHTML(`<html><body>${renderDashboard({mode:'live',get:()=>({status:'success',data:null})},{asOf:'2026-12-11'})}</body></html>`).document;
    for(const module of ['training','relations'])assert.equal(dashboard.querySelector(`[data-overview="${module}"] [data-overview-metric="done"]`).textContent,'1');
    assert.equal(dashboard.querySelectorAll('[data-completed-entry]').length,2);
    assert.ok(dashboard.querySelector('.hr-learn [data-completed-entry] a[href="#training"]'));
    assert.ok(dashboard.querySelector('.hr-events [data-completed-entry] a[href="#relations"]'));
    clearBasicModules(); assert.equal(document.querySelector('#module-editor').open,false); assert.deepEqual(moduleStore.entries,[]);
  } finally {
    moduleStore.removeEventListener('change',render); document.body.innerHTML=''; clearBasicModules(); Object.assign(moduleStore,original); setLocale('zh-CN');
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});
