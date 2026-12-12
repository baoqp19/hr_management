import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {turnoverRate} from '../js/idl-turnover-data.js';
import {createRecruitmentHandler} from '../server/recruitment-handler.js';
import {HttpError} from '../server/auth.js';
import {validateResponse} from '../js/api.js';
import {turnoverImportStore,TurnoverImportStore} from '../js/turnover-import-store.js';
import {turnoverSummary,operationsGroup} from '../js/turnover-import-model.js';
import {renderIDL,mountIDLCharts} from '../js/idl-recruitment.js';
import {destroyCharts} from '../js/charts.js';
import {setLocale,localize} from '../js/i18n.js';

const snapshot=()=>({records:[{group:operationsGroup,isTotal:false,active:584,resignations:2},{group:'周边',isTotal:false,active:90,resignations:0},{group:'合计',isTotal:true,active:674,resignations:2}]});
const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test('departure rate uses the confirmed leavers/(leavers+active) definition with real zeroes and undefined denominators',()=>{
  assert.equal(turnoverRate({active:680,resignations:2}),2/682);
  assert.equal(turnoverRate({active:205,resignations:1}),1/206);
  assert.equal(turnoverRate({active:102,resignations:0}),0);
  assert.equal(turnoverRate({active:0,resignations:0}),null);
  assert.equal(turnoverRate({active:0,resignations:2}),1);
  assert.equal(turnoverRate({active:null,resignations:2}),null);
  assert.equal(turnoverRate({active:5,resignations:-1}),null);
});

test('IDL recruitment API authenticates and reads only recruitment after turnover moves to imported files',async()=>{
  let reads=0;
  const read=async config=>{reads++;return [['Group','Budget','Private'],['IDL 合计',50,'private-123']];};
  const env={DATA_MODE:'live'};
  const denied=createRecruitmentHandler('idl',{env,requireUser:async()=>{throw new HttpError(401,'INVALID_SESSION');},readSheet:read});
  const unauthorized=response();await denied({method:'GET'},unauthorized);
  assert.equal(unauthorized.statusCode,401);assert.equal(reads,0);
  const allowed=createRecruitmentHandler('idl',{env,requireUser:async()=>{},readSheet:read});
  const success=response();await allowed({method:'GET'},success);
  assert.equal(reads,1);assert.equal(success.statusCode,200);
  assert.equal(success.body.turnover,undefined);assert.equal(success.body.records[0].budget,50);
  assert.doesNotMatch(JSON.stringify(success.body),/private-123|spreadsheetId|sheetName/);
  validateResponse(success.body,'idl');
  const invalid=validateResponse({...success.body,turnover:{period:'bad'}},'idl');
  assert.equal(invalid.records,success.body.records);assert.equal(invalid.turnover,undefined);
});

test('weekly turnover source outages retain saved summaries and logout clears employee details',async()=>{
  const summary={id:'week-2026-11-28',start:'2026-11-28',end:'2026-12-04',snapshotDate:'2026-12-04',records:snapshot().records,revision:'v1',updatedAt:'2026-12-05T03:00:00Z'};
  let failed=false;
  const store=new TurnoverImportStore({authenticated:()=>true,list:async()=>{if(failed)throw new Error('NETWORK');return [summary];}});
  store.configure({mode:'live'});await store.load();failed=true;await store.load({refresh:true});
  assert.equal(store.weeks[0].start,'2026-11-28');assert.equal(store.error,'NETWORK');
  store.clear();assert.deepEqual(store.weeks,[]);assert.equal(store.details.size,0);
});

test('IDL departure chart uses two count bars and a separate percentage line, displays numeric labels and source totals, and supports Vietnamese',()=>{
  const original={document:globalThis.document,window:globalThis.window};
  const charts=new Map();
  globalThis.window={dispatchEvent(){},Chart:class{static defaults={font:{}};constructor(canvas,config){charts.set(canvas.id,config);}destroy(){}}};
  const data={records:[{group:'BU1',rowType:'snapshot',isTotal:false,active:205,demand:10,hired:8,achievement:.8}],turnover:snapshot()};
  const sync={mode:'live',interval:60000,get:()=>({status:'success',data})};
  try {
    const leavers=[operationsGroup,operationsGroup].map((group,index)=>({employeeId:`id-${index}`,name:'Name',department:'Dept',supervisor:'Manager',grade:'3',reason:'Reason',group,departureDate:'2026-12-04'}));
    const report={id:'week-2026-11-28',start:'2026-11-28',end:'2026-12-04',snapshotDate:'2026-12-04',active:{[operationsGroup]:584,'周边':90},leavers,source:{active:'a.xlsx',leavers:'b.xlsx'},revision:'v1',updatedAt:'2026-12-05T03:00:00Z'};
    const oldReport={...report,id:'week-2026-12-06',start:'2026-12-06',end:'2026-12-12',snapshotDate:'2026-12-12',active:{BU1:205,BU3:373,'周边':102},leavers:[]};
    turnoverImportStore.weeks=[turnoverSummary(oldReport),turnoverSummary(report)];
    globalThis.document=parseHTML(`<html><body>${renderIDL(sync)}</body></html>`).document;
    mountIDLCharts(sync);
    assert.equal(document.querySelectorAll('.idl-turnover-section').length,1);
    assert.equal(document.querySelectorAll('[data-turnover-week] option').length,1);
    const toolbar=document.querySelector('.turnover-toolbar');
    assert.equal(toolbar.querySelectorAll('.turnover-icon-button').length,5);
    for(const control of toolbar.querySelectorAll('.turnover-icon-button')){
      assert.equal(control.textContent.trim(),'');assert.ok(control.querySelector('.bi'));
      assert.ok(control.getAttribute('title'));assert.ok(control.getAttribute('aria-label'));
    }
    assert.ok([...toolbar.querySelectorAll('details')].every(control=>!control.hasAttribute('open')));
    const config=charts.get('idl-turnover');
    assert.deepEqual(config.data.labels,[operationsGroup,'周边']);
    assert.deepEqual(config.data.datasets[0].data,[584,90]);
    assert.deepEqual(config.data.datasets[1].data,[2,0]);
    const line=config.data.datasets[2];
    assert.equal(line.type,'line');assert.equal(line.yAxisID,'achievement');assert.equal(line.spanGaps,false);
    for(const [index,expected] of [200/586,0].entries()) assert.ok(Math.abs(line.data[index]-expected)<1e-10);
    assert.equal(line.valueLabel(line.data[0]),'0.34%');
    assert.equal(config.options.scales.achievement.position,'right');
    assert.match(document.querySelector('.idl-turnover-summary').textContent,/0.3%/);
    assert.match(document.querySelector('.idl-turnover-section').textContent,/2026\/11\/28/);
    setLocale('vi-VN');localize(document);
    assert.match(document.querySelector('.idl-turnover-section').textContent,/Tình hình nghỉ việc IDL/);
  } finally {
    turnoverImportStore.weeks=[];
    setLocale('zh-CN');destroyCharts();
    for(const key of ['document','window']) if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];
  }
});
