import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {mapRelationsSummary} from '../server/relations-summary-mapper.js';
import {createRelationsSummaryHandler,relationsSheetConfig} from '../server/relations-summary-handler.js';
import {HttpError} from '../server/auth.js';
import {relationsWeek,validateRelationsSummary} from '../js/relations-summary-model.js';
import {RelationsSummaryStore,relationsSummaryStore} from '../js/relations-summary-store.js';
import {setSessionAuthenticated,hasToken} from '../js/api.js';
import {renderDashboard} from '../js/dashboard.js';
import {renderRelationsSummary,bindRelationsSummary,resetRelationsSummary} from '../js/relations-summary.js';
import {destroyCharts} from '../js/charts.js';
import {setLocale,localize} from '../js/i18n.js';

const headers=['WK','日期','受理渠道','分类','实名/匿名','姓名','业务类型','问题类型','反馈内容','问题处理结果','进度','处理日期','处理人工号','处理人姓名'];
const row=(date,classification,business='人事服务',issue='系统密码')=>['WK99',date,'面谈',classification,'实名','PRIVATE_NAME',business,issue,'PRIVATE_FEEDBACK','PRIVATE_RESULT','已完成',date,'PRIVATE_ID','PRIVATE_DRI'];
const serial=day=>(Date.parse(`${day}T00:00:00Z`)-Date.UTC(1899,11,30))/86400000;
const values=[headers,row('2026-11-27','投诉'),row(serial('2026-11-28'),'咨询'),row('2026/11/30','投诉','部门管理','管理方式'),row('04/12/2026','咨询','',''),row('2026-12-05','投诉'),row('2026-12-06','咨询'),row('2026-02-31','咨询'),[]];
const source=()=>({source:'google-sheets',syncedAt:'2026-12-05T03:00:00Z',...mapRelationsSummary(values,{asOf:'2026-12-05'})});
const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test('weekly summaries use dates Saturday–Friday rather than WK labels and keep every category, including blanks',()=>{
  const before=JSON.stringify(values);
  const data=source();
  const week=relationsWeek(data,{asOf:'2026-12-05'});
  assert.equal(week.start,'2026-11-28');assert.equal(week.end,'2026-12-04');
  assert.deepEqual(week.handlingStatuses,[{label:'已完成',count:3}]);
  assert.equal(week.total,3);assert.equal(week.complaints,1);assert.equal(week.consultations,2);
  assert.deepEqual(week.classification,[{label:'咨询',count:2},{label:'投诉',count:1}]);
  assert.ok(week.businessTypes.some(item=>item.label==='未分类' && item.count===1));
  assert.ok(week.issueTypes.some(item=>item.label==='未分类' && item.count===1));
  assert.equal(relationsWeek(data,{week:'2026-12-05',asOf:'2026-12-05'}).total,1);
  assert.equal(relationsWeek(data,{week:'2026-12-12',asOf:'2026-12-05'}).total,0);
  assert.equal(data.invalidDates,1);
  for(const group of ['classification','businessTypes','issueTypes'])assert.equal(week[group].reduce((sum,item)=>sum+item.count,0),week.total);
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE_|受理渠道|处理日期/);
  assert.equal(JSON.stringify(values),before);
  assert.equal(validateRelationsSummary(data),data);
});

test('schema mapping tolerates reordered headers, rejects missing or ambiguous fields, and never counts invalid dates as this week',()=>{
  const order=[7,6,5,3,1,0,2,4,8,9,10,11,12,13];
  assert.deepEqual(mapRelationsSummary(values.map(row=>order.map(index=>row[index])),{asOf:'2026-12-05'}),mapRelationsSummary(values,{asOf:'2026-12-05'}));
  assert.throws(()=>mapRelationsSummary([['Wrong layout']],{asOf:'2026-12-05'}),/HEADER/);
  assert.throws(()=>mapRelationsSummary([[...headers,'分类']],{asOf:'2026-12-05'}),/AMBIGUOUS/);
  assert.throws(()=>mapRelationsSummary(values,{asOf:'invalid'}),/INVALID_DATE/);
  const invalid=source();invalid.weeks[0].classification[0].count++;
  assert.throws(()=>validateRelationsSummary(invalid),/INVALID_RELATIONS/);
  const noDate=mapRelationsSummary([headers,row('', '咨询')],{asOf:'2026-12-05'});
  assert.equal(noDate.invalidDates,1);assert.equal(noDate.weeks.length,0);
});

test('summary API authorizes before reading, is read-only, returns only aggregates and sanitizes errors',async()=>{
  let reads=0;
  const dependencies={env:{DATA_MODE:'live'},today:()=> '2026-12-05',readSheet:async()=>{reads++;return values;}};
  const denied=createRelationsSummaryHandler({...dependencies,requireUser:async()=>{throw new HttpError(401,'INVALID_SESSION');}});
  const unauthorized=response();await denied({method:'GET'},unauthorized);assert.equal(unauthorized.statusCode,401);assert.equal(reads,0);
  const handler=createRelationsSummaryHandler({...dependencies,requireUser:async()=>{}});
  const mutation=response();await handler({method:'PUT'},mutation);assert.equal(mutation.statusCode,405);assert.equal(reads,0);
  const success=response();await handler({method:'GET'},success);
  assert.equal(success.statusCode,200);assert.equal(reads,1);validateRelationsSummary(success.body);
  assert.equal(success.headers['Cache-Control'],'private, no-store');
  assert.doesNotMatch(JSON.stringify(success.body),/PRIVATE_|spreadsheetId|sheetName/);
  const failed=createRelationsSummaryHandler({...dependencies,requireUser:async()=>{},readSheet:async()=>{throw Error('PRIVATE_KEY');}});
  const failure=response();await failed({method:'GET'},failure);
  assert.equal(failure.statusCode,502);assert.deepEqual(failure.body,{code:'RELATIONS_SOURCE_UNAVAILABLE'});
  assert.equal(relationsSheetConfig({}).sheetName,'Trang tính1');
});

test('source store coalesces reads, retains last success on failure, never substitutes demo into live, and discards late logout responses',async()=>{
  let resolveRead,fail=false,calls=0;
  const store=new RelationsSummaryStore({authenticated:()=>true,fetcher:()=>{
    calls++;if(fail)throw Error('offline');return new Promise(resolve=>{resolveRead=resolve;});
  }});store.configure({mode:'live'});
  const first=store.load();assert.equal(first,store.load({refresh:true}));await Promise.resolve();
  const data=source();resolveRead(data);await first;assert.equal(calls,1);assert.equal(store.data,data);
  fail=true;await store.load({refresh:true});assert.equal(store.status,'error');assert.equal(store.loaded,true);assert.equal(store.data,data);
  fail=false;const late=store.load({refresh:true});await Promise.resolve();store.clear();resolveRead(source());await late;
  assert.equal(store.data,null);assert.equal(store.loaded,false);assert.equal(store.status,'idle');
  const signedOut=new RelationsSummaryStore({authenticated:()=>false,fetcher:()=>assert.fail('signed-out read')});
  signedOut.configure({mode:'live'});await signedOut.load();assert.equal(signedOut.loaded,false);
});

test('four charts share the selected week, show counts and percentages, retain safe source labels, and show an honest empty week',()=>{
  const original={document:globalThis.document,window:globalThis.window};
  const saved={data:relationsSummaryStore.data,loaded:relationsSummaryStore.loaded,status:relationsSummaryStore.status,error:relationsSummaryStore.error};
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  const charts=new Map();
  globalThis.document=document;globalThis.window={dispatchEvent(){},Chart:class{static defaults={font:{}};constructor(canvas,config){charts.set(canvas.id,config);}destroy(){}}};
  Object.assign(relationsSummaryStore,{loaded:true,status:'ready',error:'',data:source()});
  const render=()=>{document.querySelector('main').innerHTML=renderRelationsSummary();bindRelationsSummary(render);};
  const choose=week=>{document.querySelector(`[data-relations-week] [value="${week}"]`).selected=true;document.querySelector('[data-relations-week]').dispatchEvent(new DOMEvent('change'));};
  try {
    resetRelationsSummary();render();choose('2026-11-28');
    assert.equal(document.querySelectorAll('canvas').length,4);
    assert.equal(document.querySelector('[data-relations-count="投诉"]').textContent,'1');
    assert.equal(document.querySelector('[data-relations-count="咨询"]').textContent,'2');
    assert.equal(charts.get('relations-pie-classification').type,'doughnut');
    assert.deepEqual(charts.get('relations-pie-classification').data.datasets[0].data,[2,1]);
    assert.match(document.querySelector('.relations-pie-legend').textContent,/66.67%/);
    assert.match(document.querySelector('.relations-pie-legend').textContent,/33.33%/);
    assert.equal(charts.get('relations-pie-classification').options.plugins.tooltip.callbacks.label({dataIndex:0,parsed:2}),'咨询: 2 (66.67%)');
    choose('2026-12-05');assert.equal(document.querySelector('[data-relations-count="投诉"]').textContent,'1');
    assert.deepEqual(charts.get('relations-pie-classification').data.datasets[0].data,[1,0]);
    Object.assign(relationsSummaryStore,{data:{...source(),weeks:[]}});render();
    assert.equal(document.querySelectorAll('canvas').length,0);
    assert.equal(document.querySelector('[data-relations-count="咨询"]').textContent,'0');
    assert.match(document.querySelector('main').textContent,/本周暂无/);
    relationsSummaryStore.loaded=false;relationsSummaryStore.status='loading';render();
    assert.equal(document.querySelector('[data-relations-count="咨询"]').textContent,'—');
    setLocale('vi-VN');localize(document);assert.match(document.querySelector('main').textContent,/Loại nghiệp vụ/);
    assert.doesNotMatch(document.querySelector('main').innerHTML,/PRIVATE_/);
  } finally {
    setLocale('zh-CN');destroyCharts();resetRelationsSummary();Object.assign(relationsSummaryStore,saved);
    for(const key of ['document','window'])if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];
  }
});
