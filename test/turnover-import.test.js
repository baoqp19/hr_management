import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {parseHTML} from 'linkedom';
import {readTurnoverFile} from '../js/turnover-file-reader.js';
import {detectHeader,mapRoster,parseDepartureDate,buildTurnoverWeek,validateTurnoverWeek,turnoverSummary,validateTurnoverSummary,recentTurnoverPeriod,operationsGroup} from '../js/turnover-import-model.js';
import {TurnoverImportStore,turnoverImportStore} from '../js/turnover-import-store.js';
import {createTurnoverImportHandler,createTurnoverDatabase} from '../server/turnover-import-handler.js';
import {HttpError} from '../server/auth.js';
import {renderIDLTurnover,bindIDLTurnover,resetIDLTurnover} from '../js/idl-turnover.js';
import {openTurnoverImport,openPreparedTurnover,openTurnoverDetails,closeTurnoverDialogs,syncTurnoverDialogs} from '../js/turnover-import-ui.js';
import {monthlyTurnover,turnoverMonthRange} from '../js/turnover-monthly-model.js';
import {setLocale,getLocale,localize} from '../js/i18n.js';

const activeRows=[['Báo cáo IDL'],['Mã nhân viên','BU','Cấp bậc'],['001','BU1','L3'],['002','BU3','L3'],['003','周边','L3'],['001','BU1','L3']];
const headers=['工号','姓名','BU','部门','主管','职级','离职原因','离职日期'];
const leaverRows=[headers,['101','Start Name','BU1','Department A','Manager A','L3','Reason A','28/11/2026'],['102','End Name','BU3','Department B','Manager B','L4','Reason B\nLine 2','04/12/2026'],['103','Old','BU1','','','L3','','27/11/2026'],['104','Future','BU3','','','L4','','05/12/2026']];
function mapped(rows,kind){return mapRoster({rows},{kind,...detectHeader(rows,kind)});}
test('both rosters require a grade column and skip ungraded staff before validating their details',()=>{
  assert.throws(()=>mapped([['工号','BU'],['1','BU1']],'active'),/TURNOVER_MAPPING/);
  assert.throws(()=>mapped([headers.filter(field=>field!=='职级')],'leavers'),/TURNOVER_MAPPING/);
  const active=mapped([...activeRows,['004','BU1','  '],['005','BU1','无职级']],'active');
  const leavers=mapped([...leaverRows,['105','No grade','BU3','','',null,'','04/12/2026'],['106','No date','BU1','','','-']],'leavers');
  assert.equal(active.skippedGrade,2);
  assert.equal(leavers.skippedGrade,2);
  const week=buildTurnoverWeek({date:'2026-12-04',active:active.records,leavers:leavers.records});
  assert.deepEqual(turnoverSummary(remote(week)).records.at(-1),{group:'合计',isTotal:true,active:3,resignations:2});
});
test('estimate missing dates between graded neighbours in either order before the week filter',()=>{
  const rows=[['1','A','BU1','','','L3','','26/11/2026'],['2','B','BU1','','','L3','',null],
    ['3','C','BU1','','','L3','',' '],['4','D','BU1','','','L3','','02/12/2026']];
  for(const order of [rows,[...rows].reverse()]){
    const {records}=mapped([headers,...order],'leavers');
    const week=buildTurnoverWeek({date:'2026-12-04',active:[],leavers:records});
    const saved=validateTurnoverWeek(remote(week),{remote:true});
    assert.deepEqual(saved.leavers.filter(row=>row.estimatedDate).map(row=>row.departureDate).sort(),['2026-11-28','2026-11-30']);
    assert.equal(saved.leavers.length,3);
  }
  assert.equal(mapped([headers,rows[0],rows[1],rows[3]],'leavers').records[1].departureDate,'2026-11-29');
  for(const order of [rows.slice(1),rows.slice(0,-1)]) {
    assert.throws(()=>mapped([headers,...order],'leavers'),error=>error.code==='TURNOVER_DATE_BOUNDS'&&error.row>1);
  }
});
function weekInput(date='2026-12-04') {
  return buildTurnoverWeek({date,snapshotDate:'2026-12-04',active:mapped(activeRows,'active').records,leavers:mapped(leaverRows,'leavers').records,source:{active:'active.xlsx',leavers:'leavers.xlsx'}});
}
const remote=record=>({...record,revision:'version-1',updatedAt:'2026-12-05T03:00:00Z'});
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
const request=(method,body,url='/api/idl-turnover')=>({method,body,url,headers:{'content-type':'application/json'}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fileFor(rows,name='data.xlsx',bookType='xlsx') {
  const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'人员');
  return new File([XLSX.write(book,{type:'buffer',bookType})],name);
}
function databaseMemory() {
  const records=new Map(),versions=new Map();
  return {records,async list(){return [...records.values()].map(turnoverSummary);},async get(id){return {record:structuredClone(records.get(id)||null),etag:String(versions.get(id)||0)};},async put(record,etag){if(String(versions.get(record.id)||0)!==etag)throw new HttpError(409,'TURNOVER_CONFLICT');records.set(record.id,structuredClone(record));versions.set(record.id,(versions.get(record.id)||0)+1);}};
}

test('Excel, legacy XLS and CSV read real bytes; header detection recognizes Chinese and Vietnamese and IDs retain leading zeroes',async()=>{
  for(const format of ['xlsx','xls','csv']) {
    const file=fileFor(activeRows,`active.${format}`,format==='xls'?'biff8':format);
    const parsed=await readTurnoverFile(file,XLSX);
    const table=parsed.sheets[0],config=detectHeader(table.rows,'active');
    assert.equal(config.headerRow,1);assert.equal(config.mapping.employeeId,0);
    const result=mapRoster(table,{kind:'active',...config});
    assert.equal(result.records[0].employeeId,'001');assert.equal(result.records.length,3);assert.equal(result.duplicates,1);
  }
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['工号','BU','职级'],[123,'BU1','L3']]);sheet.A2.z='000000';XLSX.utils.book_append_sheet(book,sheet,'Sheet');
  const parsed=await readTurnoverFile(new File([XLSX.write(book,{type:'buffer',bookType:'xlsx'})],'formatted.xlsx'),XLSX);
  assert.equal(mapRoster(parsed.sheets[0],{kind:'active',...detectHeader(parsed.sheets[0].rows,'active')}).records[0].employeeId,'000123');
  await assert.rejects(readTurnoverFile(new File(['bad'],'file.txt'),XLSX),/TURNOVER_FILE/);
  await assert.rejects(readTurnoverFile({name:'large.xlsx',size:11*1024*1024},XLSX),/TURNOVER_FILE/);
  await assert.rejects(readTurnoverFile(new File(['bad'],'bad.xlsx'),null),/TURNOVER_READER/);
});

test('imports count unique active IDL staff and select departures inclusively over the latest seven days',()=>{
  const input=weekInput(),summary=turnoverSummary(remote(input));
  assert.equal(input.start,'2026-11-28');assert.equal(input.end,'2026-12-04');
  assert.deepEqual(input.leavers.map(row=>row.employeeId),['101','102']);
  assert.deepEqual(summary.records.map(row=>[row.group,row.active,row.resignations]),[['BU1',1,1],['BU3',1,1],['周边',1,0],['合计',3,2]]);
  assert.deepEqual(validateTurnoverSummary(summary),summary);
  const boundary=buildTurnoverWeek({date:'2027-01-01',snapshotDate:'2027-01-01',active:[],leavers:[{...input.leavers[0],departureDate:'2027-01-01'}],source:{}});
  assert.equal(boundary.start,'2026-12-26');assert.equal(boundary.leavers.length,1);
  const empty=remote({...input,leavers:[]});delete empty.leavers;
  assert.deepEqual(validateTurnoverWeek(empty,{remote:true}).leavers,[]);
  assert.equal(turnoverSummary(empty).records.at(-1).resignations,0);
});

test('seven-day periods roll with the import date across weekdays, months, years and leap days',()=>{
  for(const [end,start] of [['2026-12-07','2026-12-01'],['2027-01-01','2026-12-26'],['2028-03-02','2028-02-25']]) {
    assert.deepEqual(recentTurnoverPeriod(end),{start,end});
    const dates=[new Date(Date.parse(start)-86400000).toISOString().slice(0,10),start,end,new Date(Date.parse(end)+86400000).toISOString().slice(0,10)];
    const leavers=dates.map((departureDate,index)=>({...weekInput().leavers[0],employeeId:String(index),departureDate}));
    const record=buildTurnoverWeek({date:end,active:[],leavers,source:{}});
    assert.equal(record.snapshotDate,end);
    assert.deepEqual(record.leavers.map(row=>row.departureDate),[start,end]);
    assert.deepEqual(validateTurnoverSummary(turnoverSummary(remote(record))).start,start);
  }
  assert.throws(()=>recentTurnoverPeriod('2026-02-30'),/INVALID_TURNOVER_WEEK/);
  assert.throws(()=>validateTurnoverWeek({...weekInput(),end:'2026-12-05'}),/INVALID_TURNOVER_WEEK/);
});

test('dates, unknown groups, missing IDs, ambiguous headers and conflicting duplicates cannot silently alter headcount',()=>{
  for(const value of ['2026-02-30','31/02/2026','',null,NaN,999999999])assert.equal(parseDepartureDate(value),null);
  assert.equal(parseDepartureDate('2026年12月4日'),'2026-12-04');
  assert.equal(parseDepartureDate('04/12/2026'),'2026-12-04');
  const serial=(Date.UTC(2026,11,4)-Date.UTC(1899,11,30))/86400000;
  assert.equal(parseDepartureDate(serial),'2026-12-04');
  assert.equal(parseDepartureDate(serial-1462,true),'2026-12-04');
  assert.throws(()=>mapped([['工号','BU','职级'],['','BU1','L3']],'active'),/TURNOVER_EMPLOYEE_ID/);
  assert.throws(()=>mapped([['工号','BU','职级'],['1','Unknown','L3']],'active'),/TURNOVER_GROUP/);
  assert.throws(()=>mapped([['工号','BU','职级'],['1','BU1','L3'],['1','BU3','L3']],'active'),/TURNOVER_DUPLICATE/);
  assert.throws(()=>mapped([['工号','工号','BU'],['1','1','BU1']],'active'),/TURNOVER_MAPPING/);
  const mappedGroup=mapRoster({rows:[['工号','BU','职级'],['1','Department X','L3']]},{kind:'active',headerRow:0,mapping:{employeeId:0,group:1,grade:2},groups:{'Department X':'周边'}});
  assert.equal(mappedGroup.records[0].group,'周边');
  assert.throws(()=>mapped([headers,['1','Name','BU1','','','L3','','invalid']],'leavers'),/TURNOVER_DATE/);
  assert.throws(()=>validateTurnoverWeek({...weekInput(),active:{BU1:-1,BU3:0,'周边':0}}));
  assert.throws(()=>validateTurnoverWeek({...weekInput(),snapshotDate:'2026-12-05'}));
  const bad=turnoverSummary(remote(weekInput()));bad.records[3].active=999;assert.throws(()=>validateTurnoverSummary(bad));
});

test('organization exports prefer the organization division, employee code and detailed resignation reason',()=>{
  const exportHeaders=['状态','所属BU/中央单位','姓名','人员号','立讯工号','部门','直属主管','职级','所属处级单位','离职日期','离职原因1'];
  const rows=[exportHeaders,['离职','立铠精密','Example','123','00001','制造部','Manager','4级','329971/运营管理处 VN',46362,'个人原因'],['离职','立铠精密','Other','124','00002','人资课','Manager','3级','299293/人资处 (集团）',46367,'家庭原因']];
  const detected=detectHeader(rows,'leavers');
  assert.equal(detected.mapping.employeeId,4);assert.equal(detected.mapping.group,8);assert.equal(detected.mapping.reason,10);
  const leavers=mapped(rows,'leavers').records;
  assert.deepEqual(leavers.map(row=>[row.employeeId,row.group,row.departureDate,row.reason]),[['00001',operationsGroup,'2026-12-06','个人原因'],['00002','周边','2026-12-11','家庭原因']]);
  const record=buildTurnoverWeek({date:'2026-12-12',active:leavers,leavers,source:{}});
  assert.deepEqual(validateTurnoverSummary(turnoverSummary(remote(record))).records.map(row=>[row.group,row.active,row.resignations]),[[operationsGroup,1,1],['周边',1,1],['合计',2,2]]);
  assert.doesNotMatch(JSON.stringify(turnoverSummary(remote(record))),/employeeId|个人原因|Example/);
});

test('monthly reports reconcile overlapping weeks per day, retain corrections and use the newest snapshot within the month',()=>{
  const person=(employeeId,departureDate,group=operationsGroup)=>({employeeId,departureDate,group,name:'Example',department:'Department',supervisor:'Manager',grade:'L3',reason:'Reason'});
  const active=[{employeeId:'a',group:operationsGroup},{employeeId:'b',group:'周边'}];
  const make=(date,leavers)=>remote(buildTurnoverWeek({date,active,leavers,source:{}}));
  const first=make('2026-12-07',[person('1','2026-12-01'),person('2','2026-12-07')]);
  const second=make('2026-12-12',[person('2','2026-12-07','周边'),person('3','2026-12-11')]);
  const report=monthlyTurnover([first,second],'2026-12');
  assert.equal(report.coveredDays,12);assert.equal(report.complete,false);assert.equal(report.snapshotDate,'2026-12-12');
  assert.equal(report.leavers.length,3);assert.equal(report.leavers.find(row=>row.employeeId==='2').group,'周边');
  assert.deepEqual(report.records.map(row=>[row.active,row.resignations]),[[1,2],[1,1],[2,3]]);
  const corrected=monthlyTurnover([first,{...second,leavers:second.leavers.slice(1)}],'2026-12');
  assert.deepEqual(corrected.leavers.map(row=>row.employeeId),['1','3']);
  const spanning=make('2027-01-03',[person('1','2026-12-31'),person('2','2027-01-01')]);
  const december=monthlyTurnover([spanning],'2026-12');
  assert.equal(december.coveredDays,4);assert.equal(december.leavers.length,1);assert.equal(december.snapshotDate,null);assert.equal(december.records.at(-1).active,null);
  const january=monthlyTurnover([spanning],'2027-01');
  assert.equal(january.coveredDays,3);assert.equal(january.leavers.length,1);assert.equal(january.snapshotDate,'2027-01-03');
  assert.equal(turnoverMonthRange('2028-02').end,'2028-02-29');
  assert.throws(()=>turnoverMonthRange('2026-13'),/INVALID_TURNOVER_MONTH/);
  const complete=monthlyTurnover([7,14,21,28,31].map(day=>make(`2026-12-${String(day).padStart(2,'0')}`,[])),'2026-12');
  assert.equal(complete.coveredDays,31);assert.equal(complete.complete,true);
  const mixed=monthlyTurnover([remote(weekInput()),second],'2026-12');
  assert.equal(mixed.excludedWeeks,1);assert.equal(mixed.coveredDays,7);
  assert.deepEqual(mixed.records.map(row=>row.group),[operationsGroup,'周边','合计']);
});

test('week API authenticates before reads, returns only summary data in history, and persists details with revision conflicts',async()=>{
  let accessed=false;
  const denied=createTurnoverImportHandler({env:{DATA_MODE:'live'},requireUser:async()=>{throw new HttpError(401,'SIGN_IN_REQUIRED');},database:{list(){accessed=true;}}});
  for(const method of ['GET','PUT']){const res=response();await denied(request(method,weekInput()),res);assert.equal(res.statusCode,401);assert.equal(accessed,false);}
  const database=databaseMemory(),handler=createTurnoverImportHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database});
  const call=async(method,body,url)=>{const res=response();await handler(request(method,body,url),res);return res;};
  const saved=await call('PUT',weekInput());assert.equal(saved.statusCode,201);assert.ok(saved.body.record.revision);
  const history=await call('GET');assert.equal(history.body.weeks.length,1);assert.equal(history.headers['Cache-Control'],'private, no-store');
  assert.doesNotMatch(JSON.stringify(history.body),/Start Name|Manager A|Reason A|employeeId|leavers\.xlsx/);
  const detail=await call('GET',undefined,'/api/idl-turnover?week=2026-11-28');assert.deepEqual(detail.body.record,saved.body.record);
  const stale=await call('PUT',weekInput());assert.equal(stale.statusCode,409);
  const update={...saved.body.record,leavers:[]};const result=await call('PUT',update);assert.equal(result.statusCode,200);
  assert.equal((await call('GET')).body.weeks[0].records.at(-1).resignations,0);
  assert.equal((await call('GET',undefined,'/api/idl-turnover?week=../../tasks')).statusCode,400);
  assert.equal((await call('PUT',{...weekInput(),active:{BU1:'1',BU3:0,'周边':0}})).statusCode,400);
  assert.equal((await call('PUT',{...weekInput(),extra:'x'.repeat(2*1024*1024)})).statusCode,413);
  const broken=createTurnoverImportHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database:{list(){throw new Error('PRIVATE_KEY');}}});
  const failure=response();await broken(request('GET'),failure);assert.deepEqual(failure.body,{code:'TURNOVER_UNAVAILABLE'});
});

test('Firebase access uses a bounded weekly path and conditional writes, and empty departure arrays rehydrate',async()=>{
  const input=remote({...weekInput(),leavers:[]}),firebase={...input};delete firebase.leavers;
  const calls=[];let conflict=false;
  const database=createTurnoverDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com'},{accessToken:async()=>'server-token',fetch:async(url,options)=>{
    calls.push({url,options});return new Response(JSON.stringify(url.endsWith('/idlTurnoverWeeks.json')?{[input.id]:firebase}:firebase),{status:conflict?412:200,headers:{etag:'etag-1'}});
  }});
  assert.equal((await database.list())[0].records.at(-1).resignations,0);
  const previous=await database.get(input.id);assert.deepEqual(previous.record.leavers,[]);
  await database.put(input,previous.etag);
  assert.equal(calls[2].options.headers['If-Match'],'etag-1');assert.match(calls[2].url,/\/vnhr\/idlTurnoverWeeks\/week-2026-11-28.json$/);
  assert.equal(calls[2].options.headers.Authorization,'Bearer server-token');
  await assert.rejects(database.get('../tasks'),/INVALID_TURNOVER_WEEK/);
  conflict=true;await assert.rejects(database.put(input,'old'),/TURNOVER_CONFLICT/);
});

test('two live clients share saved weeks and details, concurrent updates conflict, and a failed refresh keeps prior data',async()=>{
  const database=databaseMemory(),handler=createTurnoverImportHandler({env:{DATA_MODE:'live'},requireUser:async()=>({}),database});
  const call=async(method,body,start)=>{const res=response();await handler(request(method,body,start?`/api/idl-turnover?week=${start}`:undefined),res);if(res.statusCode>=400)throw Object.assign(new Error(res.body.code),{code:res.body.code});return res.body;};
  const make=()=>{const store=new TurnoverImportStore({authenticated:()=>true,list:async()=>(await call('GET')).weeks,detail:async start=>(await call('GET',undefined,start)).record,save:async record=>(await call('PUT',record)).record,storage:()=>{throw new Error('Live data must not enter browser storage');}});store.configure({mode:'live'});return store;};
  const a=make(),b=make();await Promise.all([a.load(),b.load()]);
  const saved=await a.save(weekInput());await b.load({refresh:true});assert.deepEqual(await b.detail(saved.start),saved);
  const two=await Promise.allSettled([a.save({...saved,leavers:[]}),b.save({...saved,leavers:[]})]);assert.equal(two.filter(result=>result.status==='fulfilled').length,1);
  const c=make();await c.load();assert.equal((await c.detail(saved.start)).leavers.length,0);
  c.listRequest=async()=>{throw new Error('NETWORK');};await c.load({refresh:true});assert.equal(c.weeks.length,1);assert.equal(c.status,'error');
  c.clear();assert.deepEqual(c.weeks,[]);assert.equal(c.details.size,0);
});

test('logout discards late history, employee detail and save responses, and signed-out clients do not read',async()=>{
  let finish;const stored=remote(weekInput());
  const store=new TurnoverImportStore({authenticated:()=>true,list:()=>new Promise(resolve=>{finish=resolve;}),detail:()=>new Promise(resolve=>{finish=resolve;}),save:()=>new Promise(resolve=>{finish=resolve;})});
  store.configure({mode:'live'});const loading=store.load();await tick();store.clear();finish([turnoverSummary(stored)]);await loading;assert.deepEqual(store.weeks,[]);
  const detail=store.detail(stored.start);await tick();store.clear();finish(stored);assert.equal(await detail,undefined);assert.equal(store.details.size,0);
  store.status='ready';const saving=store.save(weekInput());store.clear();finish(stored);assert.equal(await saving,undefined);assert.equal(store.details.size,0);
  let called=false;store.authenticated=()=>false;store.listRequest=async()=>{called=true;return [];};await store.load();assert.equal(called,false);
});

function enableDialogs(document,DOMEvent) {
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{const element=create(name,...args);if(name==='dialog'){Object.defineProperty(element,'open',{get:()=>element.hasAttribute('open')});element.showModal=()=>element.setAttribute('open','');element.close=()=>{if(element.open){element.removeAttribute('open');element.dispatchEvent(new DOMEvent('close'));}};}return element;};
}
test('import UI reads both files, previews a week, saves and reloads, opens requested employee fields, and confirms replacements',async()=>{
  const original={document:globalThis.document,window:globalThis.window,localStorage:globalThis.localStorage,XLSX:globalThis.XLSX,Date:globalThis.Date},locale=getLocale();
  let now='2026-12-03T18:00:00Z';
  globalThis.Date=class extends original.Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return original.Date.parse(now);}
  };
  const {document,Event:DOMEvent}=parseHTML('<html><body><main id="view"></main></body></html>').window;
  globalThis.document=document;globalThis.window={dispatchEvent(){}};globalThis.XLSX=XLSX;
  const values=new Map();let fail=false;
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');values.set(key,value);}};
  enableDialogs(document,DOMEvent);
  const render=()=>{document.querySelector('#view').innerHTML=renderIDLTurnover();bindIDLTurnover(document);};
  const upload=async(kind,file)=>{const input=document.querySelector(`[data-turnover-file="${kind}"]`);Object.defineProperty(input,'files',{value:[file]});input.dispatchEvent(new DOMEvent('change',{bubbles:true}));await tick();};
  const organizations=rows=>rows.map(row=>row.map(value=>value==='BU'?'所属处级单位':value==='BU1'?'329971/运营管理处 VN':['BU3','周边'].includes(value)?'240753/管理处(VN)':value));
  const prepare=async()=>{openTurnoverImport();await upload('active',fileFor(organizations([...activeRows,['004','BU1','']]),'active.xlsx'));await upload('leavers',fileFor(organizations(leaverRows),'leavers.xlsx'));document.querySelector('[data-turnover-import-form]').reportValidity=()=>true;document.querySelector('[data-turnover-preview]').click();};
  const submit=()=>document.querySelector('[data-turnover-import-form]').dispatchEvent(new DOMEvent('submit',{bubbles:true,cancelable:true}));
  try {
    setLocale('vi-VN');resetIDLTurnover();turnoverImportStore.configure({mode:'demo'});render();await turnoverImportStore.load();
    await prepare();assert.equal(document.querySelectorAll('.turnover-preview tbody tr').length,3);
    assert.equal(document.querySelector('#turnover-import input[type="date"]').value,'2026-12-04');
    assert.equal(document.querySelector('[data-turnover-period]').textContent,'28/11/2026 – 04/12/2026');
    assert.match(document.querySelector('.turnover-preview').textContent,/40%/);
    assert.match(document.querySelector('.turnover-preview').textContent,/không có cấp bậc đã bỏ qua trong hai file: 1/);
    fail=true;submit();await tick();assert.equal(document.querySelector('#turnover-import').open,true);assert.equal(document.querySelector('[data-turnover-import-error]').hidden,false);
    setLocale('zh-CN');syncTurnoverDialogs();assert.equal(document.querySelectorAll('.turnover-preview tbody tr').length,3);
    fail=false;submit();await tick();assert.equal(document.querySelector('#turnover-import').open,false);assert.equal(turnoverImportStore.weeks.length,1);
    assert.equal(document.querySelectorAll('[data-turnover-details]').length,6);
    await openTurnoverDetails('2026-11-28','周边');
    const detail=document.querySelector('#turnover-details');assert.equal(detail.querySelectorAll('tbody tr').length,1);
    for(const value of ['End Name','Department B','Manager B','L4','Reason B'])assert.match(detail.textContent,new RegExp(value));
    assert.doesNotMatch(detail.textContent,/Start Name/);detail.close();
    turnoverImportStore.configure({mode:'demo'});await turnoverImportStore.load();assert.equal(turnoverImportStore.weeks[0].records.at(-1).resignations,2);
    await prepare();assert.ok(document.querySelector('[name="replace"]'));assert.equal(document.querySelector('[data-turnover-save]').disabled,true);
    const checkbox=document.querySelector('[name="replace"]');checkbox.checked=true;checkbox.dispatchEvent(new DOMEvent('change',{bubbles:true}));assert.equal(document.querySelector('[data-turnover-save]').disabled,false);
    submit();await tick();assert.equal(turnoverImportStore.weeks.length,1);
    await openTurnoverDetails('2026-11-28','BU3');assert.match(document.querySelector('#turnover-details').textContent,/暂无数据/);
    closeTurnoverDialogs();
    now='2026-12-06T18:00:00Z';
    await prepare();assert.equal(document.querySelector('[data-turnover-period]').textContent,'2026/12/01 – 2026/12/07');
    assert.equal(document.querySelector('[name="replace"]'),null);
    submit();await tick();assert.equal(turnoverImportStore.weeks.length,2);
    turnoverImportStore.configure({mode:'demo'});await turnoverImportStore.load();
    assert.deepEqual(turnoverImportStore.weeks.map(row=>row.start),['2026-12-01','2026-11-28']);
    await openTurnoverDetails('2026-12-01','周边');
    assert.equal(document.querySelector('#turnover-details .turnover-details-body > p').textContent,'2026/12/01 – 2026/12/07');
    assert.equal(document.querySelectorAll('#turnover-details tbody tr').length,2);
    document.querySelector('#turnover-details').close();
    const mode=document.querySelector('[data-turnover-mode]');Object.defineProperty(mode,'value',{value:'month'});mode.dispatchEvent(new DOMEvent('change'));
    await tick();await tick();
    assert.match(document.querySelector('[data-turnover-coverage]').textContent,/7\/31/);
    const rateButton=document.querySelector('.turnover-summary-table tbody tr:last-child td:last-child button');rateButton.click();
    assert.match(document.querySelector('#turnover-details').textContent,/End Name/);
    assert.doesNotMatch(document.querySelector('#turnover-details').textContent,/Start Name/);
    assert.equal(document.querySelectorAll('#turnover-details tbody tr').length,2);
    document.querySelector('#turnover-details').close();
    const prepared=buildTurnoverWeek({date:'2026-12-12',active:[{employeeId:'001',group:operationsGroup}],leavers:[{...weekInput().leavers[0],group:operationsGroup,departureDate:'2026-12-11'}],source:{active:'在职.xlsx',leavers:'离职.xlsx'}});
    await openPreparedTurnover(new File([JSON.stringify(prepared)],'prepared.json'));
    assert.equal(document.querySelector('.turnover-preview tbody tr:first-child td').textContent,'1');
    submit();await tick();assert.equal(turnoverImportStore.weeks[0].end,'2026-12-12');
    closeTurnoverDialogs();turnoverImportStore.clear();assert.equal(document.querySelector('#turnover-details').open,false);assert.equal(turnoverImportStore.details.size,0);
  } finally {
    closeTurnoverDialogs();document.querySelector('#view').replaceChildren();turnoverImportStore.clear();setLocale(locale);
    for(const [key,value] of Object.entries(original))if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
});
