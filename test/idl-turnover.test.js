import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {mapIDLTurnover} from '../server/idl-turnover-mapper.js';
import {idlTurnoverConfig} from '../server/idl-turnover-source.js';
import {turnoverRate,validateIDLTurnover} from '../js/idl-turnover-data.js';
import {createRecruitmentHandler} from '../server/recruitment-handler.js';
import {HttpError} from '../server/auth.js';
import {validateResponse} from '../js/api.js';
import {SyncController} from '../js/sync.js';
import {renderIDL,mountIDLCharts} from '../js/idl-recruitment.js';
import {destroyCharts} from '../js/charts.js';
import {setLocale,localize} from '../js/i18n.js';

const values=[['IDL离职分析'],['单位','情况','WK48','WK49','WK50','WK51','WK52'],
  ['BU1','在职',206,205],['','离职',0,1],
  ['BU3','在职',374,373],['','离职',1,1],
  ['周边单位','在职',102,102],['','离职',0,0],
  ['合计','在职',682,680],['','离职',1,2],
];
const snapshot=()=>({...mapIDLTurnover(values),syncedAt:'2026-12-05T03:00:00Z'});
const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test('Sheet 4 selects the rightmost populated week, keeps merged BU labels and source totals, and returns only aggregate fields',()=>{
  const before=JSON.stringify(values);
  const report=mapIDLTurnover(values);
  assert.equal(report.period,'WK49');
  assert.deepEqual(report.records.map(row=>[row.group,row.active,row.resignations]),[['BU1',205,1],['BU3',373,1],['周边',102,0],['合计',680,2]]);
  assert.deepEqual(report.warnings,[]);
  assert.equal(JSON.stringify(values),before);
  const altered=structuredClone(values);altered[8][3]=999;
  assert.equal(mapIDLTurnover(altered).records[3].active,999);
  const config=idlTurnoverConfig({});
  assert.equal(config.sheetName,'Trang tính4');assert.equal(config.range,'A1:ZZ30');
});

test('new zeroes count as populated; incomplete or invalid latest columns never mix with an older week; WK01 follows WK52',()=>{
  const zero=structuredClone(values);for(const row of zero.slice(2))row[4]=0;
  assert.equal(mapIDLTurnover(zero).period,'WK50');
  assert.deepEqual(mapIDLTurnover(zero).records.map(row=>row.resignations),[0,0,0,0]);
  const partial=structuredClone(values);partial[2][4]=210;
  const report=mapIDLTurnover(partial);
  assert.equal(report.period,'WK50');assert.equal(report.records[0].active,210);
  assert.equal(report.records[0].resignations,null);assert.equal(report.records[1].active,null);
  assert.ok(report.warnings.includes('INCOMPLETE_TURNOVER_PERIOD'));
  partial[2][4]='#REF!';assert.ok(mapIDLTurnover(partial).warnings.includes('INVALID_TURNOVER_VALUE'));
  const boundary=structuredClone(values);boundary[1][2]='WK52';boundary[1][3]='WK01';
  assert.equal(mapIDLTurnover(boundary).period,'WK01');
  const blank=structuredClone(values);for(const row of blank.slice(2))row.splice(2);
  assert.equal(mapIDLTurnover(blank).period,null);
  assert.throws(()=>mapIDLTurnover([['Unexpected source']]),/HEADER/);
  assert.throws(()=>mapIDLTurnover([...values,['BU1','在职',1,2]]),/DUPLICATE/);
});

test('departure rate uses the confirmed leavers/(leavers+active) definition with real zeroes and undefined denominators',()=>{
  assert.equal(turnoverRate({active:680,resignations:2}),2/682);
  assert.equal(turnoverRate({active:205,resignations:1}),1/206);
  assert.equal(turnoverRate({active:102,resignations:0}),0);
  assert.equal(turnoverRate({active:0,resignations:0}),null);
  assert.equal(turnoverRate({active:0,resignations:2}),1);
  assert.equal(turnoverRate({active:null,resignations:2}),null);
  assert.equal(turnoverRate({active:5,resignations:-1}),null);
  const report=snapshot();assert.equal(validateIDLTurnover(report),report);
  assert.throws(()=>validateIDLTurnover({...report,period:'<script>x</script>'}));
  assert.throws(()=>validateIDLTurnover({...report,records:report.records.map(row=>({...row,resignations:'2'}))}));
});

test('IDL API authorizes before reading either sheet, exposes only mapped aggregates, and isolates turnover-source failure',async()=>{
  let reads=0;
  const read=async config=>{reads++;return config.sheetName==='Trang tính4' ? values : [['Group','Budget','Private'],['IDL 合计',50,'private-123']];};
  const env={DATA_MODE:'live'};
  const denied=createRecruitmentHandler('idl',{env,requireUser:async()=>{throw new HttpError(401,'INVALID_SESSION');},readSheet:read});
  const unauthorized=response();await denied({method:'GET'},unauthorized);
  assert.equal(unauthorized.statusCode,401);assert.equal(reads,0);
  const allowed=createRecruitmentHandler('idl',{env,requireUser:async()=>{},readSheet:read});
  const success=response();await allowed({method:'GET'},success);
  assert.equal(reads,2);assert.equal(success.statusCode,200);
  assert.equal(success.body.turnover.period,'WK49');assert.equal(success.body.records[0].budget,50);
  assert.doesNotMatch(JSON.stringify(success.body),/private-123|spreadsheetId|sheetName/);
  validateResponse(success.body,'idl');
  const outage=createRecruitmentHandler('idl',{env,requireUser:async()=>{},readSheet:async config=>{
    if(config.sheetName==='Trang tính4')throw Error('PRIVATE_KEY');return [['Group','Budget'],['IDL 合计',50]];
  }});
  const failed=response();await outage({method:'GET'},failed);
  assert.equal(failed.statusCode,200);assert.equal(failed.body.records[0].budget,50);
  assert.deepEqual(failed.body.turnover,{error:'TURNOVER_SOURCE_UNAVAILABLE'});
  assert.doesNotMatch(JSON.stringify(failed.body),/PRIVATE_KEY/);
  const invalid=validateResponse({...success.body,turnover:{period:'bad'}},'idl');
  assert.equal(invalid.records,success.body.records);assert.equal(invalid.turnover.error,'TURNOVER_SOURCE_UNAVAILABLE');
});

test('a turnover-only outage retains its last successful period while recruitment updates; recovery and logout clear stale state',async()=>{
  let result={records:[{hired:1}],turnover:snapshot()};
  const sync=new SyncController({mode:'live',authenticated:()=>true,fetcher:async()=>result});
  await sync.refresh('idl');
  result={records:[{hired:2}],turnover:{error:'TURNOVER_SOURCE_UNAVAILABLE'}};
  await sync.refresh('idl');
  assert.equal(sync.get('idl').data.records[0].hired,2);
  assert.equal(sync.get('idl').data.turnover.period,'WK49');
  assert.equal(sync.get('idl').data.turnover.error,'TURNOVER_SOURCE_UNAVAILABLE');
  result={records:[],turnover:{...snapshot(),period:'WK50'}};
  await sync.refresh('idl');
  assert.equal(sync.get('idl').data.turnover.period,'WK50');assert.equal(sync.get('idl').data.turnover.error,undefined);
  sync.clear();assert.equal(sync.get('idl').data,null);
});

test('IDL departure chart uses two count bars and a separate percentage line, displays numeric labels and source totals, and supports Vietnamese',()=>{
  const original={document:globalThis.document,window:globalThis.window};
  const charts=new Map();
  globalThis.window={dispatchEvent(){},Chart:class{static defaults={font:{}};constructor(canvas,config){charts.set(canvas.id,config);}destroy(){}}};
  const data={records:[{group:'BU1',rowType:'snapshot',isTotal:false,active:205,demand:10,hired:8,achievement:.8}],turnover:snapshot()};
  const sync={mode:'live',interval:60000,get:()=>({status:'success',data})};
  try {
    globalThis.document=parseHTML(`<html><body>${renderIDL(sync)}</body></html>`).document;
    mountIDLCharts(sync);
    const config=charts.get('idl-turnover');
    assert.deepEqual(config.data.labels,['BU1','BU3','周边']);
    assert.deepEqual(config.data.datasets[0].data,[205,373,102]);
    assert.deepEqual(config.data.datasets[1].data,[1,1,0]);
    const line=config.data.datasets[2];
    assert.equal(line.type,'line');assert.equal(line.yAxisID,'achievement');assert.equal(line.spanGaps,false);
    for(const [index,expected] of [100/206,100/374,0].entries()) assert.ok(Math.abs(line.data[index]-expected)<1e-10);
    assert.equal(line.valueLabel(line.data[0]),'0.49%');
    assert.equal(config.options.scales.achievement.position,'right');
    assert.match(document.querySelector('.idl-turnover-summary').textContent,/0.29%/);
    assert.match(document.querySelector('.idl-turnover-section').textContent,/WK49/);
    setLocale('vi-VN');localize(document);
    assert.match(document.querySelector('.idl-turnover-section').textContent,/Tình hình nghỉ việc IDL/);
  } finally {
    setLocale('zh-CN');destroyCharts();
    for(const key of ['document','window']) if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];
  }
});
