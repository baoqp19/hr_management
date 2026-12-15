import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseHTML} from 'linkedom';
import XLSX from 'xlsx';
import {emptyVisaRecord,validateVisaRecord,visaDaysLeft,visaStatus,filterVisas,visaToday,parseVisaDate,importVisaTable} from '../js/visa-model.js';
import {VisaStore,visaStore,visaDemoKey} from '../js/visa-store.js';
import {createVisaHandler,createVisaDatabase} from '../server/visa-handler.js';
import {visaSeed} from '../server/visa-seed.js';
import {HttpError} from '../server/auth.js';
import {renderVisas,bindVisas,enterVisas,resetVisas} from '../js/visas.js';
import {setLocale,localize} from '../js/i18n.js';
const row=(id,visaExpiry,patch={})=>({id,name:id,visaExpiry,...patch});
const record=(rows=[])=>validateVisaRecord({...emptyVisaRecord(),rows});
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
const request=(method,body)=>({method,headers:{'content-type':'application/json'},body});
const remote=input=>({...input,revision:'v1',updatedAt:'2026-12-08T00:00:00Z'});
function database() {
  let value=null,version=0;
  return {async get(){return {record:structuredClone(value),etag:String(version)};},async put(input,etag){if(etag!==String(version))throw new HttpError(409,'VISA_CONFLICT');value=structuredClone(input);version++;}};
}

test('visa reminders include today and day 10, exclude yesterday, day 11 and missing expiry, and sort earliest first',()=>{
  const today='2026-12-08';
  const rows=[row('day11','2026-12-19'),row('day10','2026-12-18'),row('expired','2026-12-07'),row('today',today),row('missing',''),row('day1','2026-12-09')];
  assert.deepEqual(filterVisas(rows,{today}).map(r=>r.id),['today','day1','day10']);
  assert.equal(visaDaysLeft(rows[1],today),10);
  assert.equal(visaStatus(rows[2],today),'expired');
  assert.equal(visaStatus(rows[4],today),'missing');
  assert.equal(visaStatus(rows[0],today),'valid');
  assert.deepEqual(filterVisas(rows,{today,status:'all',search:'DAY1'}).map(r=>r.id),['day1','day10','day11']);
  assert.equal(visaDaysLeft(row('leap','2028-03-01'),'2028-02-28'),2);
  assert.equal(visaToday(new Date('2026-12-08T17:01:00Z')),'2026-12-09');
});

test('Excel parser handles serials, 1904, DMY and Chinese dates; preserves bad dates as notes without guessing',()=>{
  assert.equal(parseVisaDate(46036),'2026-01-14');
  assert.equal(parseVisaDate(0,true),'1904-01-01');
  assert.equal(parseVisaDate(1),'1900-01-01');assert.equal(parseVisaDate(60),null);
  assert.equal(parseVisaDate('31/12/2026'),'2026-12-31');
  assert.equal(parseVisaDate('2026年12月8日'),'2026-12-08');
  assert.equal(parseVisaDate('1988/19/5'),null);
  assert.equal(parseVisaDate('2026-02-30'),null);
  const result=importVisaTable({rows:[['序号','姓名','工号','签证到期','签证开始日'],[1,'Test',123,'2026/12/18','2026/20/26'],[2,null,'C1',null,null],[3,null,null,null,null]],displayRows:[[],['1','Test','00123','2026/12/18','2026/20/26'],['2',null,'C1',null,null]]});
  assert.equal(result.rows.length,2);assert.equal(result.skipped,1);
  assert.equal(result.rows[0].employeeId,'00123');
  assert.equal(result.rows[0].visaExpiry,'2026-12-18');
  assert.equal(result.rows[0].visaStart,'');
  assert.match(result.rows[0].notes,/2026\/20\/26/);
  assert.equal(result.warnings.length,2);
  assert.throws(()=>importVisaTable({rows:[['Not a visa sheet']]}),/VISA_HEADERS/);
});

test('supplied workbook bootstrap retains all 761 populated rows and highlights missing values',()=>{
  const seed=validateVisaRecord(visaSeed);
  assert.equal(seed.rows.length,761);
  assert.equal(seed.rows.filter(r=>!r.name).length,6);
  assert.equal(seed.rows.filter(r=>!r.visaExpiry).length,2);
  assert.equal(seed.rows.filter(r=>r.notes.includes('原始日期待核对')).length,8);
  assert.equal(seed.revision,null);
});

test('visa validation rejects duplicates, bad dates and oversized content, strips unrecognized fields',()=>{
  assert.throws(()=>record([row('a','2026-02-30')]),/INVALID_VISA_DATA/);
  assert.throws(()=>record([row('a',''),row('a','')]),/INVALID_VISA_DATA/);
  assert.throws(()=>record([row('../x','')]),/INVALID_VISA_DATA/);
  assert.throws(()=>record([row('a','',{notes:'a'.repeat(3001)})]),/INVALID_VISA_DATA/);
  assert.equal('secret' in record([row('a','',{secret:'discard'})]).rows[0],false);
  assert.deepEqual(validateVisaRecord({...remote(record()),rows:undefined},{remote:true}).rows,[]);
});

test('live API bootstraps privately, persists edits across clients and rejects stale and simultaneous saves',async()=>{
  const handler=createVisaHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:database(),seed:record([row('a','2026-12-10')])});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=400)throw new Error(res.body.code);return res.body.record;};
  const make=()=>{const s=new VisaStore({fetchRecord:()=>call('GET'),saveRecord:r=>call('PUT',r),authenticated:()=>true,storage:()=>{throw new Error('Live must not use local storage');}});s.configure({mode:'live'});return s;};
  const a=make(),b=make();await Promise.all([a.load(),b.load()]);
  assert.equal(a.current().rows[0].visaExpiry,'2026-12-10');
  const edit=structuredClone(a.current());edit.rows[0].visaExpiry='2027-03-01';edit.rows[0].notes='Renewed';edit.source='updated.xlsx';await a.save(edit);
  await assert.rejects(b.save(b.current()),/VISA_CONFLICT/);
  await b.load({refresh:true});assert.deepEqual(b.current(),a.current());
  const outcomes=await Promise.allSettled([a.save(a.current()),b.save(b.current())]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  const reload=make();await reload.load();assert.equal(reload.current().rows[0].notes,'Renewed');assert.equal(reload.current().source,'updated.xlsx');assert.ok(reload.current().updatedAt);
  const empty={...reload.current(),rows:[]};await reload.save(empty);
  const again=make();await again.load();assert.deepEqual(again.current().rows,[]);
});

test('API requires authentication before data access, validates body and enforces limits',async()=>{
  let accessed=false;
  const denied=createVisaHandler({env:{DATA_MODE:'live'},requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');},database:{get(){accessed=true;}}});
  for(const method of ['GET','PUT']){const res=response();await denied(request(method,record()),res);assert.equal(res.statusCode,401);assert.equal(res.headers['Cache-Control'],'private, no-store');}
  assert.equal(accessed,false);
  const handler=createVisaHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:database()});
  for(const [body,status] of [[{},400],['{',400],[{extra:'x'.repeat(3145729)},413]]){const res=response();await handler(request('PUT',body),res);assert.equal(res.statusCode,status);}
  const res=response();await handler(request('DELETE'),res);assert.equal(res.statusCode,405);
});

test('Firebase writes use If-Match and surface concurrent changes',async()=>{
  let options;
  const db=createVisaDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com'},{accessToken:async()=>'token',fetch:async(url,opts)=>{assert.match(url,/chineseStaffVisas\/registry.json$/);options=opts;return new Response('',{status:412});}});
  await assert.rejects(db.put(record(), 'etag-value'),/VISA_CONFLICT/);
  assert.equal(options.headers['If-Match'],'etag-value');
});

test('late requests cannot restore records after logout; failed saves retain existing data',async()=>{
  let resolveFetch;const store=new VisaStore({authenticated:()=>true,fetchRecord:()=>new Promise(resolve=>{resolveFetch=resolve;}),saveRecord:async()=>{throw new Error('NETWORK');}});
  store.configure({mode:'live'});const pending=store.load();await Promise.resolve();store.clear();resolveFetch(remote(record([row('late','')])));await pending;assert.equal(store.loaded,false);assert.equal(store.record,null);
  store.fetchRecord=async()=>remote(record([row('a','')]));await store.load();
  const before=structuredClone(store.current());await assert.rejects(store.save(before),/NETWORK/);assert.deepEqual(store.current(),before);
});

test('demo persists independently, and unavailable mode does not attempt a live request',async()=>{
  const data=new Map(),storage=()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)});
  const a=new VisaStore({storage});await a.load();await a.save(record([row('demo','2026-12-10')]));
  const b=new VisaStore({storage});await b.load();assert.deepEqual(b.current(),a.current());assert.ok(data.has(visaDemoKey));
  b.configure({mode:'unavailable'});b.fetchRecord=()=>{throw new Error('must not fetch');};await b.load();assert.equal(b.status,'error');
});

test('page defaults to soon, supports search, shows bilingual labels, and escapes source content',async()=>{
  setLocale('vi-VN');visaStore.configure({mode:'demo'});
  visaStore.record=remote(record([row('today',visaToday(),{name:'<img src=x onerror=alert(1)>'}),row('old','2020-01-01'),row('future','2099-01-01')]));visaStore.loaded=true;visaStore.status='ready';
  const {document}=parseHTML(`<html><body>${renderVisas()}</body></html>`);globalThis.document=document;
  try{
    bindVisas();localize(document);
    assert.equal(document.querySelector('[data-visa-filter]').value,'soon');
    assert.equal(document.querySelectorAll('[data-visa-results] tbody tr').length,1);
    assert.equal(document.querySelector('tbody img'),null);
    assert.match(document.body.textContent,/Hết hạn trong 10 ngày/);
    assert.match(document.querySelector('tbody').textContent,/<img/);
    const search=document.querySelector('[data-visa-search]');search.value='no-match';search.dispatchEvent(new document.defaultView.Event('input'));
    assert.match(document.querySelector('tbody').textContent,/Không có hồ sơ/);
    resetVisas();
  }finally{delete globalThis.document;setLocale('zh-CN');visaStore.clear();}
});

test('source records stay outside the public browser module graph and static build paths',async()=>{
  const app=await readFile(new URL('../js/app.js',import.meta.url),'utf8');assert.match(app,/visas: renderVisas/);
  const browserFiles=['../js/visas.js','../js/visa-model.js','../js/visa-store.js','../js/api.js'];
  for(const path of browserFiles)assert.doesNotMatch(await readFile(new URL(path,import.meta.url),'utf8'),/visa-seed|server\//);
  const build=await readFile(new URL('../scripts/build.mjs',import.meta.url),'utf8');assert.doesNotMatch(build,/cp\(['"]server/);
});

function enableDialogs(document,DOMEvent) {
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{const element=create(name,...args);if(name==='dialog'){Object.defineProperty(element,'open',{get:()=>element.hasAttribute('open')});element.showModal=()=>element.setAttribute('open','');element.close=()=>{if(element.open){element.removeAttribute('open');element.dispatchEvent(new DOMEvent('close'));}};}return element;};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('visa icon actions allow cancelling deletion and persist a confirmed deletion',async()=>{
  const originalDocument=globalThis.document,originalWindow=globalThis.window,originalStorage=globalThis.localStorage;
  const storage=new Map();
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  visaStore.configure({mode:'demo'});await visaStore.load();
  await visaStore.save(record([row('delete-me',visaToday())]));
  const {document,window}=parseHTML(`<html><body>${renderVisas()}</body></html>`);
  globalThis.document=document;globalThis.window=window;
  try {
    bindVisas();
    const edit=document.querySelector('[data-visa-edit]'),remove=document.querySelector('[data-visa-remove]');
    assert.equal(edit.textContent.trim(),'');assert.equal(remove.textContent.trim(),'');
    assert.ok(edit.getAttribute('aria-label'));assert.ok(remove.getAttribute('aria-label'));
    window.confirm=()=>false;remove.click();await tick();assert.equal(visaStore.current().rows.length,1);
    window.confirm=()=>true;remove.click();await tick();assert.equal(visaStore.current().rows.length,0);
    await visaStore.load({refresh:true});assert.equal(visaStore.current().rows.length,0);
  } finally {
    resetVisas();visaStore.clear();
    if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
    if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
    globalThis.localStorage=originalStorage;
  }
});
test('editor saves, reloads, renews out of reminder list, keeps failed drafts, changes language, and clears on logout',async()=>{
  const originalDocument=globalThis.document,originalStorage=globalThis.localStorage;
  const values=new Map();let fail=false;
  const {document,Event:DOMEvent}=parseHTML('<html><body><main id="view"></main></body></html>').window;
  enableDialogs(document,DOMEvent);globalThis.document=document;
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');values.set(key,value);}};
  const render=()=>{document.querySelector('#view').innerHTML=renderVisas();bindVisas();};
  const fill=(name,value)=>{const field=document.querySelector(`#visa-editor [name="${name}"]`);field.value=value;field.dispatchEvent(new DOMEvent('input',{bubbles:true}));};
  const submit=()=>document.querySelector('[data-visa-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try{
    resetVisas();visaStore.configure({mode:'demo'});await visaStore.load();render();
    document.querySelector('[data-visa-add]').click();fill('name','Cancel me');document.querySelector('[data-visa-cancel]').click();assert.equal(visaStore.current().rows.length,0);
    document.querySelector('[data-visa-add]').click();fill('name','Test Employee');fill('employeeId','00123');fill('visaExpiry',visaToday());fill('notes','First notes');
    fail=true;submit();await tick();assert.equal(document.querySelector('#visa-editor').open,true);assert.equal(document.querySelector('[name="name"]').value,'Test Employee');assert.equal(visaStore.current().rows.length,0);
    fail=false;submit();await tick();assert.equal(document.querySelector('#visa-editor').open,false);assert.equal(visaStore.current().rows.length,1);assert.equal(document.querySelectorAll('[data-visa-edit]').length,1);
    visaStore.clear();await visaStore.load();assert.equal(visaStore.current().rows[0].employeeId,'00123');
    document.querySelector('[data-visa-edit]').click();fill('notes','Renewed draft');setLocale('vi-VN');render();assert.equal(document.querySelector('[name="notes"]').value,'Renewed draft');
    fill('visaExpiry','2099-12-31');submit();await tick();assert.equal(document.querySelectorAll('[data-visa-edit]').length,0);assert.equal(visaStore.current().rows[0].notes,'Renewed draft');
    document.querySelector('[data-visa-status="all"]').click();assert.equal(document.querySelectorAll('[data-visa-edit]').length,1);
    enterVisas();await visaStore.inflight;assert.equal(document.querySelector('[data-visa-filter]').value,'soon');assert.equal(document.querySelectorAll('[data-visa-edit]').length,0);
    document.querySelector('[data-visa-add]').click();fill('name','Private draft');resetVisas();visaStore.clear();assert.equal(document.querySelector('#visa-editor').open,false);assert.equal(document.querySelector('#visa-editor').textContent,'');assert.equal(visaStore.record,null);
  }finally{resetVisas();globalThis.document=originalDocument;globalThis.localStorage=originalStorage;setLocale('zh-CN');visaStore.clear();}
});

test('Excel import previews a chosen sheet and preserves the current register until replacement is confirmed',async()=>{
  const originals={document:globalThis.document,localStorage:globalThis.localStorage,XLSX:globalThis.XLSX};
  const values=new Map(),{document,Event:DOMEvent}=parseHTML('<html><body><main id="view"></main></body></html>').window;
  enableDialogs(document,DOMEvent);globalThis.document=document;globalThis.XLSX=XLSX;
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['Summary'],[1]]),'Summary');
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['姓名','工号','签证到期','签证开始日'],['Imported','00124','2026-12-18','2026/20/26']]),'签证登记');
  const bytes=XLSX.write(workbook,{type:'buffer',bookType:'xlsx'}),file={name:'test.xlsx',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
  const submit=()=>document.querySelector('[data-visa-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try{
    resetVisas();visaStore.configure({mode:'demo'});await visaStore.load();await visaStore.save(record([row('original',visaToday())]));
    document.querySelector('#view').innerHTML=renderVisas();bindVisas();document.querySelector('[data-visa-import]').click();
    const input=document.querySelector('[data-visa-file]');Object.defineProperty(input,'files',{value:[file]});input.dispatchEvent(new DOMEvent('change'));await tick();await tick();
    assert.match(document.querySelector('[data-visa-preview]').textContent,/Imported/);assert.equal(visaStore.current().rows[0].id,'original');
    const sheet=document.querySelector('[data-visa-sheet]');Object.defineProperty(sheet,'value',{value:'0',writable:true,configurable:true});sheet.dispatchEvent(new DOMEvent('change'));assert.equal(document.querySelector('[type="submit"]').disabled,true);
    sheet.value='1';sheet.dispatchEvent(new DOMEvent('change'));assert.equal(document.querySelector('[type="submit"]').disabled,false);
    submit();await tick();assert.equal(visaStore.current().rows[0].id,'original');
    document.querySelector('[data-visa-replace]').checked=true;submit();await tick();assert.equal(document.querySelector('#visa-editor').open,false);
    assert.equal(visaStore.current().rows[0].name,'Imported');assert.equal(visaStore.current().rows[0].employeeId,'00124');assert.match(visaStore.current().rows[0].notes,/2026\/20\/26/);assert.equal(visaStore.current().source,'test.xlsx');
    const saved=structuredClone(visaStore.current());visaStore.clear();await visaStore.load();
    assert.deepEqual(visaStore.current(),saved);
    assert.equal(document.querySelector('[data-visa-saved-at] time').getAttribute('datetime'),saved.updatedAt);
  }finally{resetVisas();Object.assign(globalThis,originals);visaStore.clear();}
});
