import { seedInstructorStore } from '../js/seed-instructors-store.js';
﻿import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { defaultReportWeek, weeklyWork, idlCumulative, dashboardReport } from '../js/weekly-report-data.js';
import { renderDashboard, bindDashboard, updateReportCapture } from '../js/dashboard.js';
import { moduleStore } from '../js/module-store.js';
import {relationsSummaryStore} from '../js/relations-summary-store.js';
import {turnoverImportStore} from '../js/turnover-import-store.js';
import {createReportSnapshot} from '../js/report-image.js';
import { setLocale, localize } from '../js/i18n.js';

const activity = patch => ({id:'training',module:'training',title:'Training',owner:'HR',status:'已完成',completionDate:'2026-12-04',photos:[],...patch});
const records = ['2026-11-28','2026-12-04','2026-12-05'].flatMap((date,i)=>['BU1','BU3'].map((group,bu)=>({rowType:'snapshot',group,date,demand:100,budget:bu?2019:940,active:(bu?1980:915)+i,newHires:bu?i:0,directHires:bu?i:0,resignations:bu?null:0})));
const idl = [
  {rowType:'snapshot',group:'BU1',isSubtotal:true,isDetail:false,date:null,demand:10,hired:8,pending:2,achievement:.8},
  {rowType:'snapshot',group:'合计',isTotal:true,isDetail:false,date:null,demand:10,hired:8,pending:2,achievement:.8},
  {rowType:'snapshot',group:'BU1',isDetail:true,date:null,demand:10,hired:8,pending:2,achievement:.8},
];
const sync = {mode:'live',get:module=>({status:'success',data:{records:module==='dl'?records:idl,...(module==='dl'?{layout:'dl-weekly'}:{layout:'idl-detail',turnover:{period:'WK49',records:[{group:'合计',isTotal:true,active:680,resignations:2}]}})}})};

test('Saturday opens the just-closed report; Friday and Sunday use the current week, across years',()=>{
  assert.deepEqual(defaultReportWeek('2026-12-05'),{start:'2026-11-28',end:'2026-12-04'});
  assert.deepEqual(defaultReportWeek('2026-12-04'),{start:'2026-11-28',end:'2026-12-04'});
  assert.deepEqual(defaultReportWeek('2026-12-06'),{start:'2026-12-05',end:'2026-12-11'});
  assert.deepEqual(defaultReportWeek('2027-01-02'),{start:'2026-12-26',end:'2027-01-01'});
});

test('weekly work uses explicit date meanings and excludes future days, other weeks and cases from activities',()=>{
  const entries=[activity({}),activity({id:'old',completionDate:'2026-11-27'}),activity({id:'sat',completionDate:'2026-12-05'}),
    activity({id:'pending',status:'进行中'}),
    activity({id:'case',module:'relations',type:'咨询',relationSection:'cases',date:'2026-12-02'}),
    activity({id:'exception',module:'relations',type:'异常',status:'进行中',date:'2026-12-03'}),
    activity({id:'old-case',module:'relations',type:'异常',relationSection:'cases',date:'2026-11-27'}),
  ];
  const tasks=[
    {id:'finished',title:'Done',status:'done',dueDate:'2026-11-10',completedAt:'2026-11-28'},
    {id:'deadline',title:'Due',status:'todo',dueDate:'2026-12-04',completedAt:null},
    {id:'old-task',status:'done',dueDate:'2026-11-20',completedAt:'2026-11-27',updatedAt:'2026-12-04'},
    {id:'missing-completion',status:'done',dueDate:'2026-12-01',completedAt:null},
    {id:'saturday',status:'done',dueDate:'2026-12-05',completedAt:'2026-12-05'},
  ];
  const before=JSON.stringify({entries,tasks});
  const report=weeklyWork(entries,tasks,{asOf:'2026-12-05'});
  assert.equal(report.start,'2026-11-28');
  assert.deepEqual(report.activities.rows.map(row=>row.id),['training','pending']);
  assert.deepEqual(report.cases.map(row=>row.id),['case','exception']);
  assert.deepEqual(report.caseCounts,{consultations:1,exceptions:1});
  assert.deepEqual(report.completedTasks.map(row=>row.id),['finished']);
  assert.deepEqual(report.rows.map(row=>row.id),['deadline','exception','case','missing-completion','finished']);
  assert.equal(weeklyWork(entries,tasks,{asOf:'2026-12-01',week:'2026-11-28'}).cases.length,0);
  assert.equal(JSON.stringify({entries,tasks}),before);
});

test('one selected period controls DL and activities without falling back; IDL stays latest cumulative without double counting detail rows',()=>{
  const entries=[activity({})];
  const previous=dashboardReport(sync,entries,[],{asOf:'2026-12-05'});
  assert.equal(previous.dl.end,previous.end);
  assert.equal(previous.activities.start,previous.start);
  assert.equal(previous.dl.total.active,2897);
  assert.equal(previous.dl.total.newHires,1);
  assert.equal(previous.dl.total.resignations,null);
  assert.equal(previous.dl.total.newHiresDays,2);
  assert.equal(previous.idl.rows.length,2);
  const current=dashboardReport(sync,entries,[],{asOf:'2026-12-05',week:'2026-12-05'});
  assert.equal(current.dl.total.active,2899);
  assert.equal(current.activities.rows.length,0);
  assert.deepEqual(current.idl,previous.idl);
  const missing=dashboardReport(sync,entries,[],{asOf:'2026-12-05',week:'2026-11-21'});
  assert.equal(missing.dl.total.active,null);
  assert.equal(missing.activities.rows.length,0);
  assert.ok(missing.weeks.includes(missing.start));
  assert.deepEqual(idlCumulative([
    {rowType:'snapshot',date:'2026-12-01',hired:1},
    {rowType:'snapshot',date:'2026-12-05',hired:2},
    {rowType:'snapshot',date:'2026-12-06',hired:3},
  ],'2026-12-05').rows.map(row=>row.hired),[2]);
});

test('participant totals count completed activities in the report end month, excluding future dates and other modules',()=>{
  const {entries,loaded}=moduleStore;
  const sync={get:()=>({status:'success',data:null})};
  try {
    moduleStore.loaded=true;
    moduleStore.entries=[
      activity({id:'old',completionDate:'2026-11-27',count:87}),
      activity({id:'lesson',count:17}),
      activity({id:'earlier-month',completionDate:'2026-12-01',count:10}),
      activity({id:'same-month-outside-week',completionDate:'2026-12-05',count:3}),
      activity({id:'ongoing',status:'进行中',completionDate:null,count:25}),
      activity({id:'event',module:'relations',relationSection:'activities',count:18}),
      activity({id:'other',module:'relations',relationSection:'activities',completionDate:null,date:'2026-11-28',count:4}),
      activity({id:'next',module:'relations',relationSection:'activities',completionDate:'2026-12-06',count:38}),
    ];
    const totals=()=>{
      const doc=parseHTML(renderDashboard(sync,{asOf:'2026-12-05'})).document;
      return ['training','relations'].map(key=>doc.querySelector(`[data-overview="${key}"] [data-overview-metric="participants"]`).textContent.trim().split(' ')[0]);
    };
    assert.deepEqual(totals(),['30','18']);
    moduleStore.entries.push(activity({id:'missing-count',completionDate:'2026-12-02',count:null}));
    assert.deepEqual(totals(),['—','18']);
    moduleStore.entries=[];
    assert.deepEqual(totals(),['0','0']);
    moduleStore.loaded=false;
    assert.deepEqual(totals(),['—','—']);
  } finally { Object.assign(moduleStore,{entries,loaded}); }
});

test('dashboard week control, capture/escape/navigation, refresh and failure labels work without modifying saved entries',async()=>{
  const original={document:globalThis.document,window:globalThis.window};
  const seedLoaded=seedInstructorStore.loaded;
  seedInstructorStore.loaded=true;
  const store={entries:moduleStore.entries,loaded:moduleStore.loaded,status:moduleStore.status,error:moduleStore.error,load:moduleStore.load};
  const sourceStore={data:relationsSummaryStore.data,loaded:relationsSummaryStore.loaded,error:relationsSummaryStore.error,load:relationsSummaryStore.load};
  const turnoverState={weeks:turnoverImportStore.weeks,load:turnoverImportStore.load};
  turnoverImportStore.weeks=[{id:'week-2026-12-01',start:'2026-12-01',end:'2026-12-07',snapshotDate:'2026-12-07',records:[{group:'运营管理处 VN',isTotal:false,active:584,resignations:2},{group:'周边',isTotal:false,active:96,resignations:0},{group:'合计',isTotal:true,active:680,resignations:2}]}];
  turnoverImportStore.load=async()=>{};
  Object.assign(relationsSummaryStore,{loaded:true,error:'',data:{weeks:[{start:'2026-11-28',end:'2026-12-04',total:3,consultations:1,complaints:2,businessTypes:[{label:'人事服务',count:2},{label:'未分类',count:1}]}]},load:async()=>{}});
  const {document,Event:DOMEvent}=parseHTML('<html><body><main id="app-view"></main></body></html>').window;
  globalThis.document=document;globalThis.window={scrollTo(){},dispatchEvent(){}};
  let reads=0;
  Object.assign(moduleStore,{entries:[activity({title:'<script>bad</script>',count:125}),
    ...['2026-11-28','2026-12-04',null].map(date=>({module:'relations',relationSection:'penalty',date,employeeId:'A'})),
    {module:'relations',relationSection:'injury',date:'2026-12-01'},
    activity({id:'consultation',module:'relations',type:'咨询',date:'2026-12-02',status:'进行中'}),
    activity({id:'exception-1',module:'relations',type:'异常',date:'2026-12-03'}),
    activity({id:'exception-2',module:'relations',type:'异常',date:'2026-12-04'}),
  ],loaded:true,status:'ready',error:'',load:async()=>{reads++;}});
  const reportSync={...sync,refreshAll:async()=>{reads++;}};
  const render=()=>{
    updateReportCapture(true);
    document.querySelector('main').innerHTML=renderDashboard(reportSync,{asOf:'2026-12-05'});
    bindDashboard(render,reportSync);localize(document);
  };
  const choose=week=>{const select=document.querySelector('[data-report-week]');select.querySelector(`[value="${week}"]`).selected=true;select.dispatchEvent(new DOMEvent('change'));};
  try {
    setLocale('zh-CN');
    const pendingText=asOf=>{
      const view=parseHTML(renderDashboard(reportSync,{asOf})).document;
      const stage=createReportSnapshot({overview:view.querySelector('.dashboard-overview'),
        report:view.querySelector('#weekly-report'),week:{start:'2026-12-26',end:'2027-01-01'}},document);
      const text=stage.querySelector('[data-overview="idl"] [data-overview-cell]:nth-child(4) .staffing-amount').textContent;
      stage.parentElement.remove();
      return text;
    };
    assert.match(pendingText('2026-12-31'),/2 人 \(停招\)/);
    assert.doesNotMatch(pendingText('2027-01-01'),/停招/);
    setLocale('vi-VN');render();
    assert.deepEqual([...document.querySelectorAll('[data-overview]')].map(node=>node.dataset.overview),['idl','dl','recruitment-comparison','training','seed-instructors','cases','dl-turnover','idl-turnover','relations','turnover-comparison']);
    const dlCard=document.querySelector('[data-overview="dl"]');
    assert.equal(dlCard.querySelectorAll('.overview-channels > div > div').length,2);
    assert.deepEqual([...dlCard.querySelectorAll('.overview-channels i')].map(i=>i.className),
      ['bi bi-person-plus-fill','bi bi-briefcase-fill']);
    assert.match(dlCard.querySelector('.overview-channels').textContent,/100%/);
    assert.equal(dlCard.querySelector('.overview-rate-ring'),null);
    assert.ok(document.querySelector('[data-overview="idl"] .overview-rate-ring [data-overview-metric="achievement"]'));
    for(const key of ['dl-turnover','idl-turnover']) {
      const card=document.querySelector(`[data-overview="${key}"]`);
      assert.ok(card.querySelector('.overview-rate-ring [data-overview-metric="turnoverRate"]'));
      assert.ok(card.querySelector('.module-data > .overview-week-change'));
    }
    const overviewValues = key => [...document.querySelectorAll(`[data-overview="${key}"] .module-data strong`)].map(node=>node.textContent);
    assert.deepEqual(overviewValues('dl'),['400','1','0,3%']);
    assert.deepEqual(overviewValues('dl-turnover'),['2.897','—','—']);
    assert.equal(document.querySelector('[data-overview="dl-turnover"]').getAttribute('href'),'#dl');
    assert.equal(document.querySelector('[data-overview="dl-turnover"] small').textContent,'28/11/2026 – 04/12/2026');
    assert.deepEqual(overviewValues('idl'),['8','10','80%','2']);
    assert.deepEqual(overviewValues('idl-turnover'),['680','2','0,29%']);
    assert.equal(document.querySelector('[data-overview="idl-turnover"]').getAttribute('href'),'#idl');
    assert.equal(document.querySelector('[data-overview="idl-turnover"] small').textContent,'01/12/2026 – 07/12/2026');
    assert.deepEqual(overviewValues('seed-instructors'),['219','3','216','12','22','2']);
    assert.equal(document.querySelector('[data-overview="seed-instructors"]').getAttribute('href'),'#training');
    assert.deepEqual(overviewValues('training'),['1','1']);
    const trainingPeople=()=>document.querySelector('[data-overview="training"] [data-overview-metric="participants"]').textContent;
    assert.match(trainingPeople(),/^125 /);
    assert.deepEqual(overviewValues('relations'),['0','0']);
    assert.deepEqual(overviewValues('cases'),['1','2','2','1']);
    const changes=()=>[...document.querySelectorAll('[data-overview="cases"] .overview-week-change b')].map(node=>node.textContent);
    assert.deepEqual(changes(),['+1 lần','+2 vụ','+2 lần','+1 vụ']);
    const tones=selector=>[...document.querySelectorAll(`[data-overview="cases"] ${selector}`)].map(node=>node.dataset.textTone || '');
    assert.deepEqual(tones('.overview-week-change b'),['emphasis','negative','negative','negative']);
    assert.equal(document.querySelector('[data-overview="cases"] h3').textContent,'Dữ liệu quan hệ nhân viên');
    assert.deepEqual([...document.querySelectorAll('[data-overview="cases"] .staffing-amount')].map(el=>el.textContent),['1 lần','2 vụ','2 lần','1 vụ']);
    assert.equal(document.querySelector('[data-overview="cases"]').getAttribute('href'),'#relations');
    assert.equal(document.querySelector('[data-action="export-all"], [data-action="new-task"]'), null);
    assert.ok(document.querySelector('.dashboard-overview + .weekly-report-toolbar + .weekly-report'));
    assert.equal(document.querySelectorAll('[data-report-week]').length,1);
    assert.ok(document.querySelector('.report-board-heading [data-report-week]'));
    assert.equal(document.querySelector('[data-completed-week]'),null);
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,1);
    assert.match(document.querySelector('.activity-participants').textContent,/125/);
    document.querySelectorAll('canvas').forEach(canvas=>{canvas.toDataURL=()=> 'data:image/png;base64,dGVzdA==';});
    const snapshot=createReportSnapshot({overview:document.querySelector('.dashboard-overview'),report:document.querySelector('#weekly-report'),week:{start:'2026-11-28',end:'2026-12-04'}},document);
    assert.match(snapshot.querySelector('.activity-participants').textContent,/125/);
    assert.equal(snapshot.querySelectorAll('.overview-comparison svg').length,1);
    assert.equal(snapshot.querySelectorAll('.hr-quadrants > .hr-group').length,4);
    assert.ok(snapshot.querySelector('.hr-events .completed-activities-panel'));
    assert.equal(snapshot.querySelector('.hr-turnover'),null);
    const circles=snapshot.querySelectorAll('.rate-arc circle');
    assert.equal(circles.length,10);
    for(const key of ['dl-turnover','idl-turnover']){
      assert.ok(snapshot.querySelector(`.hr-care [data-overview="${key}"] [data-overview-metric="resignations"]`));
    }
    for (const circle of circles) {
      assert.equal(circle.getAttribute('fill'),'none');
      assert.match(circle.getAttribute('stroke'),/^#[0-9a-f]{6}$/i);
      assert.ok(Number(circle.getAttribute('stroke-width'))>0);
    }
    assert.equal(snapshot.querySelector('[data-report-week]'),null);
    assert.equal(snapshot.querySelector('.report-board-week-text').textContent,'28/11/2026 – 04/12/2026');
    snapshot.parentElement.remove();
    assert.match(document.querySelector('[data-completed-entry]').textContent,/<script>bad<\/script>/);
    assert.equal(document.querySelector('script'),null);
    assert.equal(document.querySelector('.dashboard-overview .module-foot'),null);
    for (const key of ['dl','idl','training','relations']) assert.equal(document.querySelector(`[data-overview="${key}"] small`),null);
    assert.equal(document.querySelector('.weekly-report-heading'),null);
    assert.equal(document.querySelector('.weekly-metrics-grid'),null);
    assert.equal(document.querySelector('.weekly-work-counts'),null);
    assert.equal(document.querySelector('#completed-activities-title').textContent,'Hoạt động trong tuần');
    assert.equal(document.querySelector('.weekly-work'),null);
    assert.ok(document.querySelector('.dashboard-overview .hr-learn .completed-activity-grid'));
    assert.equal(document.querySelector('.hr-events .completed-activity-grid'),null);
    choose('2026-12-05');
    assert.equal(document.querySelectorAll('[data-overview]').length,10);
    assert.equal(document.querySelector('[data-overview="headcount"]'),null);
    assert.deepEqual(overviewValues('idl-turnover'),['680','2','0,29%']);
    assert.equal(document.querySelector('[data-overview="idl-turnover"] small').textContent,'01/12/2026 – 07/12/2026');
    assert.deepEqual(overviewValues('cases'),['0','0','0','0']);
    assert.match(trainingPeople(),/^125 /);
    assert.deepEqual(changes(),['-1 lần','-2 vụ','-2 lần','-1 vụ']);
    assert.deepEqual(tones('.overview-week-change b'),['emphasis','positive','positive','positive']);
    assert.deepEqual(tones('[data-overview-metric]'),['','positive','positive','positive']);
    assert.equal(document.querySelector('[data-overview="cases"] canvas'),null);
    assert.deepEqual(overviewValues('training'),['1','1']);
    assert.deepEqual(overviewValues('relations'),['0','0']);
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,0);
    assert.deepEqual(overviewValues('dl'),['200','2','1%']);
    assert.deepEqual(overviewValues('dl-turnover'),['2.899','—','—']);
    const unavailable=parseHTML(`<html><body>${renderDashboard({get:()=>({status:'error',data:null})},{asOf:'2026-12-05'})}</body></html>`).document;
    for(const key of ['dl','dl-turnover']) assert.ok([...unavailable.querySelectorAll(`[data-overview="${key}"] .module-data strong`)].every(node=>node.textContent==='—'));
    document.querySelector('[data-report-capture]').click();
    assert.equal(document.body.classList.contains('weekly-report-capture'),true);
    const compactButtons=[...document.querySelectorAll('.weekly-report-toolbar button')];
    assert.equal(compactButtons.length,2);
    assert.ok(compactButtons.every(button=>button.textContent.trim() === '' && button.querySelector('i')));
    assert.deepEqual(compactButtons.map(button=>button.getAttribute('aria-label')),['Tải ảnh báo cáo','Thoát chế độ chụp']);
    assert.ok(compactButtons.every(button=>button.getAttribute('title') === button.getAttribute('aria-label')));
    assert.equal(document.querySelector('[data-report-refresh]'),null);
    assert.ok(document.querySelector('.report-board-heading [data-report-week]'));
    assert.equal(document.querySelector('[data-report-download]').dataset.reportWeekStart,'2026-12-05');
    choose('2026-11-28');
    assert.equal(document.querySelector('[data-report-download]').dataset.reportWeekStart,'2026-11-28');
    assert.deepEqual(overviewValues('dl'),['400','1','0,3%']);
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,1);
    choose('2026-12-05');
    // A data refresh must preserve capture mode.
    render();assert.equal(document.body.classList.contains('weekly-report-capture'),true);
    const escape=new DOMEvent('keydown',{bubbles:true});Object.defineProperty(escape,'key',{value:'Escape'});
    // Refresh can move focus outside the view; Escape must still exit.
    document.body.dispatchEvent(escape);
    assert.equal(document.body.classList.contains('weekly-report-capture'),false);
    document.querySelector('[data-report-capture]').click();updateReportCapture(false);
    assert.equal(document.body.classList.contains('weekly-report-capture'),false);
    render();document.querySelector('[data-report-refresh]').click();
    await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2);
    moduleStore.loaded=false;moduleStore.status='error';moduleStore.error='NETWORK';render();
    assert.deepEqual(overviewValues('training'),['—','—']);
    assert.deepEqual(overviewValues('cases'),['0','0','—','—']);
    relationsSummaryStore.data={weeks:[]};render();
    assert.deepEqual(changes(),['→ Không đổi','→ Không đổi','—','—']);
    assert.deepEqual(tones('.overview-week-change b'),['muted','muted','muted','muted']);
    assert.match(document.querySelector('.weekly-report-footer').textContent,/Đồng bộ thất bại/);
  } finally {
    seedInstructorStore.loaded=seedLoaded;
    setLocale('zh-CN');Object.assign(moduleStore,store);Object.assign(relationsSummaryStore,sourceStore);Object.assign(turnoverImportStore,turnoverState);updateReportCapture(false);
    if(original.document===undefined)delete globalThis.document;else globalThis.document=original.document;
    if(original.window===undefined)delete globalThis.window;else globalThis.window=original.window;
  }
});
