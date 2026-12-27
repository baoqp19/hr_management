import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {parseHTML} from 'linkedom';
import {relationsCasesSeed as seed} from '../server/relations-cases-seed.js';
import {validateCasesRecord,mapCasesTable,summarizeCases,caseStatus} from '../js/relations-cases-model.js';
import {RelationsSummaryStore,relationsSummaryStore} from '../js/relations-summary-store.js';
import {createRelationsCasesHandler,createRelationsCasesDatabase} from '../server/relations-cases-handler.js';
import {renderRelationsSummary,resetRelationsSummary} from '../js/relations-summary.js';
import {renderCasesPanel,bindCasesPanel,resetCasesView} from '../js/relations-cases-ui.js';
import {caseFields} from '../js/relations-cases-model.js';
import {setLocale} from '../js/i18n.js';
import {today} from '../js/utils.js';
import XLSX from 'xlsx';
import {HttpError} from '../server/auth.js';

const res=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
const request=(method,body)=>({method,headers:{'content-type':'application/json'},body});
test('supplied workbook preserves 85 cases and reconciles reporting-week counts and processing status',()=>{
  const record=validateCasesRecord(seed);assert.equal(record.entries.length,85);
  const dates=record.entries.map(row=>row.date).sort();assert.equal(dates[0],'2026-11-01');assert.equal(dates.at(-1),'2026-12-10');
  const summary=summarizeCases(record.entries,{asOf:'2026-12-11'});
  assert.equal(summary.weeks.reduce((sum,row)=>sum+row.total,0),85);
  assert.equal(summary.weeks.reduce((sum,row)=>sum+row.complaints,0),6);
  const week=summary.weeks.find(row=>row.start==='2026-12-05');
  assert.equal(week.total,9);assert.equal(week.consultations,9);assert.equal(week.complaints,0);
  assert.deepEqual(week.handlingStatuses,[{label:'已完成',count:9}]);
  assert.ok(record.entries.every(row=>row.feedback));
  assert.ok(record.entries.some(row=>row.result&&row.handlerId&&row.handlerName));
  assert.equal(caseStatus('未完成'),'待处理');assert.equal(caseStatus('Đang xử lý'),'处理中');
});
test('Excel parser handles duplicate date/month headers, dates without timezone shifts, categories and invalid rows',()=>{
  const head=['日期','日期','咨询','业务类型','问题类型','反馈内容','进度','完成日期'];
  const row=[46331,'11月','投诉','人事服务','薪资','Feedback','Đã hoàn thành \n已完成',46332];
  const mapped=mapCasesTable([head,row]);assert.equal(mapped[0].date,'2026-11-05');assert.equal(mapped[0].month,'11月');
  assert.equal(mapped[0].classification,'投诉');assert.equal(mapped[0].completionDate,'2026-11-06');
  const reordered=[7,6,5,4,3,2,0,1];
  assert.deepEqual(mapCasesTable([head,row].map(row=>reordered.map(index=>row[index]))),mapped);
  const changed=[...row];changed[6]='处理中';assert.equal(mapCasesTable([head,changed])[0].id,mapped[0].id);
  assert.throws(()=>mapCasesTable([head,[...row.slice(0,7),'2026-02-31']]),error=>error.row===2);
  assert.throws(()=>mapCasesTable([head,['11月',...row.slice(1)]]),error=>error.row===2);
  assert.throws(()=>validateCasesRecord({...seed,entries:[seed.entries[0],seed.entries[0]]}));
});
test('registry authorizes before seed/database access, validates writes and prevents lost concurrent edits',async()=>{
  let reads=0,writes=0,current=null;
  const database={get:async()=>{reads++;return {record:current,etag:'etag'};},put:async(record,etag)=>{assert.equal(etag,'etag');writes++;current=record;}};
  const deps={env:{DATA_MODE:'live'},seed,database,requireUser:async()=>{}};
  let result=res();await createRelationsCasesHandler({...deps,requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');}})(request('GET'),result);
  assert.equal(result.statusCode,401);assert.equal(reads,0);
  const handler=createRelationsCasesHandler(deps);
  result=res();await handler(request('GET'),result);assert.deepEqual(result.body.record,seed);assert.equal(writes,0);
  assert.equal(result.headers['Cache-Control'],'private, no-store');
  const edited=structuredClone(seed);edited.entries[0].progress='处理中';edited.entries[0].result='Updated handling result';
  result=res();await handler(request('PUT',edited),result);assert.equal(result.statusCode,201);assert.equal(writes,1);
  validateCasesRecord(result.body.record,{remote:true});assert.equal(current.entries[0].progress,'处理中');
  result=res();await handler(request('PUT',edited),result);assert.equal(result.statusCode,409);assert.equal(writes,1);
  result=res();await handler(request('GET'),result);assert.equal(result.body.record.entries[0].result,'Updated handling result');
  result=res();await handler(request('PUT',{entries:'bad'}),result);assert.equal(result.statusCode,400);
  result=res();await createRelationsCasesHandler({...deps,database:{get:async()=>{throw new Error('PRIVATE_KEY');}}})(request('GET'),result);
  assert.equal(result.statusCode,503);assert.doesNotMatch(JSON.stringify(result.body),/PRIVATE_KEY/);
});
test('sheet rows, saved edits and new cases share a single weekly report after refresh',async()=>{
  const rows=[
    ['日期','分类','业务类型','问题类型','反馈内容','进度'],
    ['2026-12-15','咨询','A','B','Question','处理中'],
    ['2026-12-16','咨询','A','C','Other','待处理'],
  ];
  let stored=null;
  const handler=createRelationsCasesHandler({
    env:{DATA_MODE:'live'},requireUser:async()=>{},
    readSheet:async config=>{assert.equal(config.sheetName,'Trang tính1');return rows;},
    database:{get:async()=>({record:stored,etag:'v1'}),put:async record=>{stored=record;}},
  });
  async function call(method,body) {
    const result=res();
    await handler(request(method,body),result);
    assert.ok([200,201].includes(result.statusCode));
    return result.body.record;
  }
  const first=await call('GET');
  assert.equal(first.entries.length,2);
  assert.equal(stored,null);
  const edit={...first.entries[0],classification:'投诉',progress:'已完成'};
  const added={...first.entries[1],id:'new-case',feedback:'New question'};
  const saved=await call('PUT',{...first,entries:[edit,added]});
  assert.equal(saved.entries.length,3);
  assert.equal(stored.entries.length,2);
  rows[2][5]='已完成';
  rows.push(['2026-12-17','咨询','A','B','From sheet','待处理']);
  const refreshed=await call('GET');
  assert.equal(refreshed.entries.length,4);
  assert.equal(refreshed.entries.find(row=>row.id===first.entries[1].id).progress,'已完成');
  const [week]=summarizeCases(refreshed.entries,{asOf:'2026-12-18'}).weeks;
  assert.deepEqual([week.consultations,week.complaints],[3,1]);
});
test('registry database uses a conditional shared write and propagates ETag conflicts',async()=>{
  const calls=[];let status=200;
  const database=createRelationsCasesDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com/'},{accessToken:async()=>'server-only',fetch:async(url,options)=>{
    calls.push({url,options});return new Response('null',{status,headers:{etag:'etag'}});
  }});
  assert.deepEqual(await database.get(),{record:null,etag:'etag'});
  assert.match(calls[0].url,/\/vnhr\/relationsCases\/registry.json$/);
  await database.put(seed,'etag');assert.equal(calls[1].options.headers['If-Match'],'etag');
  status=412;await assert.rejects(database.put(seed,'old'),{code:'RELATIONS_CONFLICT'});
});
test('edits recompute all weekly charts locally, coalesce loads and schedule no polling by default',async()=>{
  let reads=0,writes=0;let record=structuredClone(seed);
  const store=new RelationsSummaryStore({authenticated:()=>true,fetcher:async()=>{reads++;return record;},saver:async input=>{writes++;return record={...input,revision:'revision-1',updatedAt:'2026-12-11T01:00:00Z'};}});
  store.configure({mode:'live'});const first=store.start();assert.equal(first,store.load());await first;
  assert.equal(reads,1);assert.equal(store.interval,0);assert.equal(store.timer,undefined);
  const input=structuredClone(store.current());const entry=input.entries.find(row=>row.date==='2026-12-10');
  entry.classification='投诉';entry.progress='处理中';entry.businessType='Test category';
  await store.save(input);assert.equal(writes,1);assert.equal(reads,1);
  const week=store.data.weeks.find(row=>row.start==='2026-12-05');assert.equal(week.complaints,1);assert.equal(week.consultations,8);
  assert.ok(week.handlingStatuses.some(row=>row.label==='处理中'&&row.count===1));
  assert.ok(week.businessTypes.some(row=>row.label==='Test category'&&row.count===1));
  await store.load();assert.equal(reads,1);await store.load({refresh:true});assert.equal(reads,2);
  store.clear();assert.equal(store.record,null);assert.equal(store.data,null);
});
test('case UI shows the selected week, fourth status chart and safely escaped workbook text',()=>{
  const saved={record:relationsSummaryStore.record,data:relationsSummaryStore.data,loaded:relationsSummaryStore.loaded,status:relationsSummaryStore.status,error:relationsSummaryStore.error};
  const original=globalThis.document;
  const {document}=parseHTML('<html><body><main></main></body></html>').window;globalThis.document=document;
  try {
    const record=structuredClone(seed);record.entries.find(row=>row.date==='2026-12-10').feedback='<img src=x onerror=alert(1)>';
    Object.assign(relationsSummaryStore,{record,data:summarizeCases(record.entries,{asOf:'2026-12-11'}),loaded:true,status:'ready',error:''});
    resetRelationsSummary();document.querySelector('main').innerHTML=renderRelationsSummary();
    assert.equal(document.querySelectorAll('.relations-cases-table tbody tr').length,9);
    assert.equal(document.querySelectorAll('canvas').length,4);assert.equal(document.querySelector('.relations-cases-table img'),null);
    assert.ok(document.querySelector('[data-case-import]'));assert.ok(document.querySelector('[data-case-new]'));
    assert.match(document.querySelector('.relations-cases-table').textContent,/<img src=x onerror=alert\(1\)>/);
  }finally{resetRelationsSummary();Object.assign(relationsSummaryStore,saved);if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
test('new routes share the existing function and private seed is excluded from static build inputs',async()=>{
  const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url)));
  assert.equal(config.rewrites.find(row=>row.source==='/api/relations-cases').destination,'/api/training?section=relations-cases');
  const entries=await readdir(new URL('../api/',import.meta.url));
  assert.equal(entries.includes('relations-cases.js'),false);
  assert.equal(entries.filter(name=>name.endsWith('.js')).length,12);
  assert.ok(!entries.includes('relations-cases.js'));assert.ok(!entries.includes('relations-summary.js'));
  const build=await readFile(new URL('../scripts/build.mjs',import.meta.url),'utf8');assert.doesNotMatch(build,/['"]server['"]/);
});

test('case editor saves every field, retains failed and refreshed drafts, filters history and batches duplicate imports',async()=>{
  const originals={document:globalThis.document,FormData:globalThis.FormData,XLSX:globalThis.XLSX};
  const originalStore={record:relationsSummaryStore.record,data:relationsSummaryStore.data,loaded:relationsSummaryStore.loaded,status:relationsSummaryStore.status,error:relationsSummaryStore.error,mode:relationsSummaryStore.mode,fetcher:relationsSummaryStore.fetcher,saver:relationsSummaryStore.saver,authenticated:relationsSummaryStore.authenticated};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  globalThis.document=document;globalThis.XLSX=XLSX;
  globalThis.FormData=class{constructor(form){this.values=[...form.querySelectorAll('[name]')].map(field=>[field.name,field.value||'']);}[Symbol.iterator](){return this.values[Symbol.iterator]();}};
  const store=relationsSummaryStore;let remote={...structuredClone(seed),revision:'revision-1',updatedAt:'2026-12-11T01:00:00Z'},writes=0,fail=false;
  const render=()=>{document.querySelector('main').innerHTML=renderCasesPanel({week:{start:'2026-12-05',end:'2026-12-11'}});bindCasesPanel(render);};
  const fill=(name,value)=>{const field=document.querySelector(`[data-case-editor] [name="${name}"]`);if(field.tagName==='SELECT')field.querySelector(`option[value="${value}"]`).selected=true;else field.value=value;field.dispatchEvent(new DOMEvent('input',{bubbles:true}));};
  const submit=()=>document.querySelector('[data-case-editor]').dispatchEvent(new DOMEvent('submit',{cancelable:true}));
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  try {
    resetCasesView();store.configure({mode:'live'});store.authenticated=()=>true;store.fetcher=async()=>remote;
    store.saver=async input=>{if(fail)throw new Error('NETWORK');if(input.revision!==remote.revision)throw new Error('RELATIONS_CONFLICT');writes++;return remote={...input,revision:`revision-${writes+1}`,updatedAt:new Date().toISOString()};};
    await store.load();render();
    const editingId=document.querySelector('[data-case-edit]').dataset.caseEdit;
    document.querySelector('[data-case-edit]').click();
    assert.equal(document.querySelectorAll('[data-case-editor] [name]').length,Object.keys(caseFields).length);
    fill('feedback','Revised feedback');fill('handlerId','00123');fill('progress','处理中');
    render();assert.equal(document.querySelector('[name="feedback"]').value,'Revised feedback');
    fail=true;submit();await tick();assert.ok(document.querySelector('[data-case-editor]'));assert.equal(writes,0);
    fail=false;submit();await tick();assert.equal(document.querySelector('[data-case-editor]'),null);assert.equal(writes,1);
    assert.equal(store.current().entries.find(row=>row.id===editingId).handlerId,'00123');
    assert.equal(store.current().entries.find(row=>row.id===editingId).progress,'处理中');
    document.querySelector('[data-case-edit]').click();fill('result','Stale draft');
    remote={...remote,revision:'other-client'};await store.load({refresh:true});render();
    submit();await tick();assert.equal(writes,1);assert.equal(document.querySelector('[name="result"]').value,'Stale draft');assert.equal(store.error,'RELATIONS_CONFLICT');
    document.querySelector('[data-case-cancel]').click();
    const scope=document.querySelector('[name="scope"]');scope.querySelector('[value="all"]').selected=true;scope.dispatchEvent(new DOMEvent('change'));
    assert.equal(document.querySelectorAll('tbody tr').length,15);assert.equal(document.querySelector('[data-case-next]').disabled,false);
    document.querySelector('[data-case-next]').click();assert.match(document.querySelector('.case-list-pagination').textContent,/2 \/ 6/);
    const workbook=XLSX.utils.book_new();XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
      ['日期','分类','业务类型','问题类型','反馈内容','进度'],[today(),'投诉','Test category','Test issue','Imported feedback','待处理'],
    ]),'Cases');
    const bytes=XLSX.write(workbook,{type:'buffer',bookType:'xlsx'});
    const file={name:'cases.xlsx',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
    const chooseFile=async()=>{const input=document.querySelector('[data-case-import]');Object.defineProperty(input,'files',{value:[file]});input.dispatchEvent(new DOMEvent('change'));await tick();await tick();};
    await chooseFile();assert.equal(store.current().entries.length,85);assert.equal(writes,1);
    document.querySelector('[data-case-import-save]').click();await tick();assert.equal(store.current().entries.length,86);assert.equal(writes,2);
    await chooseFile();assert.equal(document.querySelector('[data-case-import-save]').disabled,true);assert.equal(writes,2);
    setLocale('vi-VN');render();assert.match(document.querySelector('main').textContent,/Tình trạng xử lý/);assert.doesNotMatch(document.querySelector('main').textContent,/搜索/);
  } finally {resetCasesView();Object.assign(store,originalStore);Object.assign(globalThis,originals);setLocale('zh-CN');}
});
