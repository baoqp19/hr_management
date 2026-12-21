import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { initialTrainingPlan, validateTrainingPlan } from '../js/training-plan-model.js';
import { TrainingPlanStore, trainingPlanStore, trainingPlanDemoKey } from '../js/training-plan-store.js';
import { renderTrainingPlan, bindTrainingPlan, configureTrainingPlan, clearTrainingPlan, closeTrainingPlanEditor } from '../js/training-plan.js';
import { createTrainingPlanHandler, createTrainingPlanDatabase } from '../server/training-plan-handler.js';
import { HttpError } from '../server/auth.js';
import { setLocale, localize } from '../js/i18n.js';

const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
const request=(method,body)=>({method,headers:{'content-type':'application/json'},body});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const remote=record=>({...record,revision:'version-1',updatedAt:'2026-12-09T09:00:00Z'});
function memoryDatabase() {
  let record=null,version=0;
  return {async get(){return{record:structuredClone(record),etag:String(version)};},async put(value,etag){if(etag!==String(version))throw new HttpError(409,'TRAINING_PLAN_CONFLICT');record=structuredClone(value);version++;}};
}
function liveClients() {
  const database=memoryDatabase();
  const handler=createTrainingPlanHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database});
  const call=async(method,body)=>{const res=response();await handler(request(method,body),res);if(res.statusCode>=400)throw Object.assign(new Error(res.body.code),{code:res.body.code});return res.body.record;};
  const client=()=>{const store=new TrainingPlanStore({fetchRecord:()=>call('GET'),saveRecord:record=>call('PUT',record),authenticated:()=>true,storage:()=>{throw new Error('Live data must not use local storage');}});store.configure({mode:'live'});return store;};
  return {client,call};
}

test('all 11 programs preserve the supplied titles, organizers and inclusive month ranges',()=>{
  const plan=initialTrainingPlan();
  assert.equal(plan.year,2027);assert.equal(plan.rows.length,11);
  assert.deepEqual(plan.rows.map(row=>[row.startMonth,row.endMonth]),[[1,12],[2,5],[4,9],[5,5],[7,10],[8,9],[10,12],[11,11],[11,11],[11,11],[12,12]]);
  assert.equal(plan.rows.filter(row=>row.organizer==='园区').length,3);
  assert.match(plan.rows[5].notes,/9-8月/);
  assert.match(plan.rows[7].title,/PM、JMP、DOE、FA/);
  assert.deepEqual(validateTrainingPlan(plan),plan);
  const copy=initialTrainingPlan();copy.rows[0].title='changed';assert.equal(initialTrainingPlan().rows[0].title,'种子教官培训');
});

test('plan validation constrains year, months, unique identities, text, revisions and Firebase empty arrays',()=>{
  for(const patch of [{year:2028},{id:'../tasks'},{rows:{}},{revision:'../x'}])assert.throws(()=>validateTrainingPlan({...initialTrainingPlan(),...patch}),/INVALID_TRAINING_PLAN/);
  for(const patch of [{title:''},{title:'x'.repeat(201)},{organizer:''},{notes:'x'.repeat(2001)},{startMonth:0},{endMonth:13},{startMonth:8,endMonth:7},{startMonth:1.5},{startMonth:'1'}]) {
    const input=initialTrainingPlan();Object.assign(input.rows[0],patch);assert.throws(()=>validateTrainingPlan(input),/INVALID_TRAINING_PLAN/);
  }
  const duplicate=initialTrainingPlan();duplicate.rows[1].id=duplicate.rows[0].id;assert.throws(()=>validateTrainingPlan(duplicate));
  const empty=remote({id:'2027',year:2027,rows:[]});delete empty.rows;
  assert.deepEqual(validateTrainingPlan(empty,{remote:true}).rows,[]);
  assert.throws(()=>validateTrainingPlan({id:'2027',year:2027,revision:null}),/INVALID_TRAINING_PLAN/);
  assert.equal('private' in validateTrainingPlan({...initialTrainingPlan(),private:'discard'}),false);
});

test('shared plans persist initial data, every edit and additions across clients/reloads, rejecting concurrent writes',async()=>{
  const {client}=liveClients();const a=client(),b=client();await Promise.all([a.load(),b.load()]);
  assert.equal(a.record,null);
  const saved=await a.save(a.current());assert.ok(saved.revision);
  await assert.rejects(b.save(b.current()),/TRAINING_PLAN_CONFLICT/);
  await b.load({refresh:true});const edited=structuredClone(b.current());
  Object.assign(edited.rows[0],{title:'New training',organizer:'New organizer',startMonth:2,endMonth:6,notes:'Saved notes\nSecond line'});
  edited.rows.push({id:'new-course',title:'Added course',organizer:'Campus',startMonth:12,endMonth:12,notes:''});
  await b.save(edited);
  const c=client();await c.load();assert.equal(c.current().rows.length,12);assert.deepEqual(c.current().rows[0],edited.rows[0]);
  await a.load({refresh:true});await b.load({refresh:true});
  const results=await Promise.allSettled([a.save(a.current()),b.save(b.current())]);
  assert.equal(results.filter(item=>item.status==='fulfilled').length,1);
  const d=client();await d.load();const empty={...d.current(),rows:[]};await d.save(empty);
  const reopened=client();await reopened.load();assert.deepEqual(reopened.current().rows,[]);
});

test('API authenticates first, validates payloads and body limits, and sanitizes database errors',async()=>{
  let reads=0;
  const unauth=createTrainingPlanHandler({env:{DATA_MODE:'live'},requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');},database:{get(){reads++;}}});
  const denied=response();await unauth(request('PUT',initialTrainingPlan()),denied);assert.equal(denied.statusCode,401);assert.equal(reads,0);
  const handler=createTrainingPlanHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:memoryDatabase()});
  for(const [body,status] of [[{year:2026},400],['x'.repeat(524289),413]]) {const res=response();await handler(request('PUT',body),res);assert.equal(res.statusCode,status);}
  const unsupported=response();await handler(request('POST'),unsupported);assert.equal(unsupported.statusCode,405);
  const broken=createTrainingPlanHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:{get(){throw new Error('private credentials');}}});
  const failed=response();await broken(request('GET'),failed);assert.deepEqual(failed.body,{code:'TRAINING_PLAN_UNAVAILABLE'});
});

test('database writes stay at the 2027 planning path and use server authorization and ETag compare-and-swap',async()=>{
  const calls=[];
  const database=createTrainingPlanDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com'},{accessToken:async()=>'server-token',fetch:async(url,options)=>{
    calls.push({url,options});return new Response(options.method==='PUT'?'null':JSON.stringify(remote(initialTrainingPlan())),{headers:{etag:'"7"'}});
  }});
  const previous=await database.get();await database.put(previous.record,previous.etag);
  assert.ok(calls.every(call=>call.url==='https://example.firebaseio.com/vnhr/trainingPlans/2027.json'));
  assert.equal(calls[1].options.headers['If-Match'],'"7"');assert.equal(calls[1].options.headers.Authorization,'Bearer server-token');
});

test('demo saves survive reopening, failed writes preserve saved data, and logout discards late reads/writes',async()=>{
  const values=new Map();let fail=false;
  const storage={getItem:key=>values.get(key)??null,setItem(key,value){if(fail)throw new Error('quota');values.set(key,value);}};
  const a=new TrainingPlanStore({storage:()=>storage});await a.load();await a.save(a.current());
  const b=new TrainingPlanStore({storage:()=>storage});await b.load();assert.deepEqual(b.current(),a.current());
  fail=true;const edited=structuredClone(b.current());edited.rows[0].title='Unsaved';await assert.rejects(b.save(edited));assert.notEqual(b.current().rows[0].title,'Unsaved');
  assert.ok(values.has(trainingPlanDemoKey));
  let finishRead;
  const late=new TrainingPlanStore({authenticated:()=>true,fetchRecord:()=>new Promise(resolve=>{finishRead=resolve;})});late.configure({mode:'live'});
  const loading=late.load();await tick();late.clear();finishRead(remote(initialTrainingPlan()));await loading;assert.equal(late.loaded,false);assert.equal(late.record,null);
  let finishWrite;
  const writing=new TrainingPlanStore({authenticated:()=>true,fetchRecord:async()=>null,saveRecord:()=>new Promise(resolve=>{finishWrite=resolve;})});writing.configure({mode:'live'});await writing.load();
  const pending=writing.save(writing.current());writing.clear();finishWrite(remote(initialTrainingPlan()));await pending;assert.equal(writing.record,null);
});

test('Gantt shows all 12 months and 11 schedules, edits persist, drafts survive failures/locale changes, and deletion is explicit',async()=>{
  const original={document:globalThis.document,window:globalThis.window,storage:trainingPlanStore.storage};
  const values=new Map();let fail=false;
  const storage={getItem:key=>values.get(key)??null,setItem(key,value){if(fail)throw new Error('quota');values.set(key,value);}};
  globalThis.document=parseHTML('<html><body><main></main></body></html>').document;
  globalThis.window={dispatchEvent(){}};
  const create=document.createElement.bind(document);
  document.createElement=name=>{const element=create(name);if(name==='dialog'){element.showModal=()=>{element.open=true;};element.close=()=>{element.open=false;element.dispatchEvent(new document.defaultView.Event('close'));};}return element;};
  const submit=async()=>{document.querySelector('[data-training-form]').dispatchEvent(new document.defaultView.Event('submit',{bubbles:true,cancelable:true}));await tick();};
  const input=(name,value)=>{const control=document.querySelector(`[name="${name}"]`);if(control.tagName==='SELECT')Object.defineProperty(control,'value',{configurable:true,value});else control.value=value;control.dispatchEvent(new document.defaultView.Event('input'));};
  try {
    trainingPlanStore.storage=()=>storage;configureTrainingPlan({mode:'demo'});
    document.querySelector('main').innerHTML=renderTrainingPlan();bindTrainingPlan();await trainingPlanStore.load();
    const table = document.querySelector('.activity-plan table');
    assert.deepEqual([...table.querySelectorAll('thead th')].map(cell=>cell.textContent),['月份','活动名称','状态','参加人数','活动图片']);
    assert.equal(table.querySelectorAll('tbody tr').length,11);
    assert.equal(table.querySelector('tbody td').textContent,'1—12月');
    const select=table.querySelector('[data-activity="training-2027-1"]');
    select.querySelector('option[value="1"]').selected=true;
    select.dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));
    assert.equal(JSON.parse(values.get('vnhr.demo.training-plan.2027'))['training-2027-1'],true);
    assert.equal(values.has('vnhr.demo.relations-plan.2027'),false);
    table.querySelector('[data-field="count"]').click();
    const attendance=document.querySelector('.plan-editor form');
    attendance.querySelector('input').value='24';
    await attendance.onsubmit(new document.defaultView.Event('submit'));
    assert.equal(table.querySelector('[data-field="count"]').textContent.trim(),'24');
    assert.equal(document.querySelectorAll('.training-gantt tbody tr').length,11);
    assert.equal(document.querySelectorAll('.training-gantt thead tr:last-child th').length,12);
    assert.equal(document.querySelectorAll('.training-gantt-bar').length,11);
    assert.equal(document.querySelector('.training-gantt tbody tr:nth-child(2) .training-gantt-span').getAttribute('colspan'),'4');
    assert.equal(document.querySelector('.training-gantt tbody tr:nth-child(6) .training-gantt-span').getAttribute('colspan'),'2');
    document.querySelector('[data-training-save]').click();await tick();assert.ok(trainingPlanStore.current().revision);
    document.querySelector('.training-title-edit').click();
    input('title','<img src=x onerror=alert(1)>');input('organizer','Updated organizer');input('startMonth','2');input('endMonth','5');input('notes','Updated notes');
    setLocale('vi-VN');bindTrainingPlan();
    assert.equal(document.querySelector('[name="title"]').value,'<img src=x onerror=alert(1)>');
    await submit();assert.equal(trainingPlanStore.current().rows[0].startMonth,2);assert.equal(trainingPlanStore.current().rows[0].endMonth,5);
    assert.equal(document.querySelector('.training-gantt img'),null);
    assert.ok(document.querySelector('[data-activity="training-2027-1"].implemented'));
    assert.equal(document.querySelector('[data-id="training-2027-1"][data-field="count"]').textContent.trim(),'24');
    const reopened=new TrainingPlanStore({storage:()=>storage});await reopened.load();assert.equal(reopened.current().rows[0].organizer,'Updated organizer');
    document.querySelector('[data-training-new]').click();input('title','Added course');input('organizer','Campus');input('startMonth','8');input('endMonth','9');await submit();
    assert.equal(trainingPlanStore.current().rows.length,12);
    document.querySelector('.training-gantt-bar').click();input('title','Unsaved draft');fail=true;await submit();
    assert.equal(document.querySelector('[name="title"]').value,'Unsaved draft');assert.equal(document.querySelector('[data-training-error]').hidden,false);
    assert.notEqual(trainingPlanStore.current().rows[0].title,'Unsaved draft');fail=false;
    closeTrainingPlanEditor();document.querySelector('.training-gantt-bar').click();input('title','Stale editor draft');
    const external=JSON.parse(values.get(trainingPlanDemoKey));external.revision='external-version';external.rows[0].title='Saved by another user';storage.setItem(trainingPlanDemoKey,JSON.stringify(external));
    await trainingPlanStore.load({refresh:true});await submit();
    assert.equal(trainingPlanStore.current().rows[0].title,'Saved by another user');
    assert.equal(document.querySelector('[name="title"]').value,'Stale editor draft');
    assert.match(document.querySelector('[data-training-error]').textContent,/người khác/);
    closeTrainingPlanEditor();document.querySelector('.training-gantt-bar').click();document.querySelector('[data-training-delete]').click();
    assert.equal(trainingPlanStore.current().rows.length,12);await submit();assert.equal(trainingPlanStore.current().rows.length,11);
    localize(document);assert.match(document.querySelector('#training-plan-title').textContent,/Kế hoạch đào tạo năm 2027/);
    clearTrainingPlan();assert.equal(trainingPlanStore.record,null);assert.equal(document.querySelector('#training-plan-editor').open,false);
  } finally {
    closeTrainingPlanEditor();document.querySelector('main').replaceChildren();clearTrainingPlan();trainingPlanStore.storage=original.storage;setLocale('zh-CN');
    for(const key of ['document','window'])if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];
  }
});
