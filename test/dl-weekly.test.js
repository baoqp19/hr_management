import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mapSheet } from '../server/data-mapper.js';
import { getSheetConfig } from '../config/sheets.config.js';
import { createRecruitmentHandler } from '../server/recruitment-handler.js';
import { dlWeek, dlWeeklyReport } from '../js/dl-weekly-data.js';
import { renderDL, mountDLCharts } from '../js/dl-recruitment.js';
import { bindRecruitmentFilters } from '../js/recruitment-ui.js';
import { renderDashboard } from '../js/dashboard.js';
import { destroyCharts } from '../js/charts.js';
import { validateResponse } from '../js/api.js';
import { setLocale, localize } from '../js/i18n.js';

const config = getSheetConfig('dl', {});
const values = [
  ['BU','日期','','11月28','11月29','11月30','12月1','12月2','12月3','12月4'],
  ['','','','','','WK49'],
  ['','','','Sat','Sun','Mon','Tue','Wed','Thu','Fri'],
  ['BU1','编制','',940,940,940,940,940,940,940],
  ['','在职','',918,918,918,920,918,915],
  ['','需求','',0,0,0,0,0,0,0],
  ['','入职','',0,0,0,0,0,0,0],
  ['','实际入职','',0,0,0,0,0,0,0],
  ['','离职','',0,0,1,0,1,3],
  ['BU3','编制','',2.019,2.019,2.019,2.019,2.019,2.019,2.019],
  ['','在职','',2012,2018,2018,1995,1986,1981],
  ['','需求','',0,0,0,0,0,0,0],
  ['','入职','',9,0,29,20,9,2,0],
  ['','放弃','',0,0,16,7,2,0,0],
  ['','实际','',9,0,13,13,7,2,0],
  ['','离职','',1,2,3,36,17,7],
  ['合计','编制','',942.019,942.019,942.019,942.019,942.019,942.019,942.019],
  ['','在职','',2930,2936,2936,2915,2904,2896,0],
  ['','入职','',9,0,29,20,9,2,0],
  ['','离职','',1,2,4,36,18,10,0],
  ['','实际','',999,999,999,999,999,999,999],
];
const mapped = () => mapSheet(values, config);
const response = () => ({setHeader(){},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test('DL cross-tab reads the actual layout, corrects the confirmed BU3 budget and recomputes totals without counting source totals twice', () => {
  const result = mapped();
  assert.equal(result.layout,'dl-weekly');
  assert.equal(result.records.length,21);
  assert.deepEqual(result.warnings,[]);
  const latest=result.records.filter(row=>row.date==='2026-12-03');
  assert.deepEqual(latest.map(row=>row.budget),[940,2019,2959]);
  assert.deepEqual(latest.map(row=>row.active),[915,1981,2896]);
  assert.equal(latest[2].achievement,2896/2959);
  assert.notEqual(latest[2].achievement,(915/940+1981/2019)/2);
  const friday=result.records.find(row=>row.date==='2026-12-04'&&row.isTotal);
  assert.equal(friday.active,null); assert.equal(friday.resignations,null); assert.equal(friday.achievement,null);
  assert.equal(friday.newHires,0);
  assert.equal('private' in latest[0],false);
});

test('DL weeks start on Saturday, end on Friday and cross months and years', () => {
  assert.deepEqual(dlWeek('2026-11-28'),{start:'2026-11-28',end:'2026-12-04'});
  assert.deepEqual(dlWeek('2026-12-04'),{start:'2026-11-28',end:'2026-12-04'});
  assert.deepEqual(dlWeek('2026-12-05'),{start:'2026-12-05',end:'2026-12-11'});
  assert.deepEqual(dlWeek('2027-01-01'),{start:'2026-12-26',end:'2027-01-01'});
  const crossing=structuredClone(values);
  crossing[0]=['BU','日期','','12月26','12月27','12月28','12月29','12月30','12月31','1月1'];
  assert.equal(mapSheet(crossing,config).records.at(-1).date,'2027-01-01');
  assert.throws(()=>mapSheet(values,{...config,reportYear:2025}),/INVALID_DL_REPORT_YEAR/);
  const duplicate=structuredClone(values); duplicate[0][4]='11月28';
  assert.throws(()=>mapSheet(duplicate,config),/AMBIGUOUS_DL_DATE/);
});

test('weekly DL flows sum Saturday–Friday inclusively while stock metrics use one latest common day', () => {
  const report=dlWeeklyReport(mapped().records,{asOf:'2026-12-05'});
  assert.equal(report.start,'2026-11-28'); assert.equal(report.end,'2026-12-04');
  assert.equal(report.snapshotDate,'2026-12-03');
  assert.deepEqual(report.groups.map(row=>[row.newHires,row.resignations]),[[0,5],[44,66]]);
  assert.equal(report.total.newHires,44); assert.equal(report.total.resignations,71);
  assert.equal(report.total.budget,2959); assert.equal(report.total.active,2896);
  assert.equal(report.total.newHiresDays,7); assert.equal(report.total.resignationsDays,6);
  // Use actual arrivals supplied by the source; stock metrics are not summed across days.
  assert.equal(report.newHires.reduce((sum,value)=>sum+value,0),44);
  assert.equal(report.resignations.at(-1),null);
  const previous={...mapped().records[0],date:'2026-11-27',newHires:999,resignations:999};
  const next={...mapped().records[0],date:'2026-12-05',newHires:888,resignations:888};
  const bounded=dlWeeklyReport([...mapped().records,previous,next],{week:'2026-11-28',asOf:'2026-12-05'});
  assert.equal(bounded.total.newHires,44); assert.equal(bounded.total.resignations,71);
});

test('DL handles live week changes, missing days, true zeroes, incomplete BU data and zero budgets without inventing values', () => {
  const records=mapped().records;
  const empty=dlWeeklyReport(records,{week:'2026-12-05',asOf:'2026-12-05'});
  assert.equal(empty.total.active,null); assert.equal(empty.total.newHires,null);
  const partial=dlWeeklyReport(records,{asOf:'2026-11-30'});
  assert.equal(partial.total.newHires,22); assert.equal(partial.total.resignations,7);
  assert.equal(partial.total.newHiresDays,3); assert.equal(partial.newHires[3],null);
  const zero=records.filter(row=>!row.isTotal).map(row=>({...row,budget:0,active:0,newHires:0,resignations:0}));
  const report=dlWeeklyReport(zero,{asOf:'2026-12-04'});
  assert.equal(report.total.newHires,0); assert.equal(report.total.achievement,null);
  const oneBU=dlWeeklyReport(records.filter(row=>row.group!=='BU3'),{asOf:'2026-12-04'});
  assert.equal(oneBU.total.active,null); assert.equal(oneBU.total.newHires,null);
  assert.equal(oneBU.groups[1].newHiresDays,0);
  const updated=[...records,...['BU1','BU3'].map(group=>({group,date:'2026-12-05',rowType:'snapshot',budget:100,active:90,newHires:3,resignations:1}))];
  assert.equal(dlWeeklyReport(updated,{asOf:'2026-12-05'}).total.newHires,6);
  const blanks=dlWeeklyReport([],{asOf:'2026-12-05'});
  assert.equal(blanks.total.active,null); assert.equal(blanks.total.newHires,null);
  const differentMissingDays=records.map(row=>({...row,newHires:(row.group==='BU1'&&row.date==='2026-11-28')||(row.group==='BU3'&&row.date==='2026-11-29')?null:row.newHires}));
  assert.equal(dlWeeklyReport(differentMissingDays,{asOf:'2026-12-05'}).total.newHiresDays,5);
});

test('DL rejects duplicate metrics and keeps unexpected fractional or invalid counts missing', () => {
  assert.throws(()=>mapSheet([...values,['BU1','实际入职','',1]],config),/AMBIGUOUS_DL_METRIC/);
  assert.throws(()=>mapSheet([...values,['BU3','实际入职','',1]],config),/AMBIGUOUS_DL_METRIC/);
  const invalid=structuredClone(values);
  invalid.find(row=>row[0]==='BU3'&&row[1]==='编制')[3]=2.02;
  invalid.find(row=>row[1]==='实际')[3]='private text';
  const result=mapSheet(invalid,config);
  assert.equal(result.records[1].budget,null); assert.equal(result.records[1].newHires,null);
  assert.ok(result.warnings.includes('INVALID_budget')); assert.ok(result.warnings.includes('INVALID_newHires'));
  assert.equal(JSON.stringify(result).includes('private text'),false);
});

test('DL reads actual arrivals directly, ignores raw hires, preserves zero and never falls back when actual values are missing',()=>{
  const source=structuredClone(values);
  source.find(row=>row[1]==='入职')[3]=500;
  source.find(row=>row[1]==='实际入职')[3]=3;
  source.find(row=>row[1]==='实际')[3]=11;
  const report=dlWeeklyReport(mapSheet(source,config).records,{asOf:'2026-12-05'});
  assert.equal(report.groups[0].newHires,3);
  assert.equal(report.groups[1].newHires,46);
  assert.equal(report.total.newHires,49);
  assert.equal(report.total.active,2896);
  const zeroDay=mapSheet(source,config).records.filter(row=>row.date==='2026-11-29');
  assert.deepEqual(zeroDay.map(row=>row.newHires),[0,0,0]);
  source.find(row=>row[1]==='实际')[3]='';
  const blankDay=mapSheet(source,config).records.filter(row=>row.date==='2026-11-28');
  assert.deepEqual(blankDay.map(row=>row.newHires),[3,null,null]);
  const missing=mapSheet(source.filter(row=>row[1]!=='实际入职'),config);
  assert.ok(missing.warnings.includes('UNMAPPED_newHires'));
  assert.equal(dlWeeklyReport(missing.records,{asOf:'2026-12-05'}).total.newHires,null);
});

test('authorized DL API reads 人力 and returns validated weekly metrics without private source fields', async () => {
  assert.equal(config.spreadsheetId,'1yEd4cPF_VFZ9ilAwrGkRWxYCkr_o4N6LNKdgN_0leaU');
  assert.equal(getSheetConfig('dl',{DL_SPREADSHEET_ID:'custom'}).spreadsheetId,'custom');
  const handler=createRecruitmentHandler('dl',{env:{DATA_MODE:'live',DL_SHEET_NAME:'DL'},requireUser:async()=>({}),readSheet:async config=>{
    assert.equal(config.sheetName,'人力'); return values;
  }});
  const res=response(); await handler({method:'GET',headers:{}},res);
  assert.equal(res.statusCode,200); assert.equal(res.body.layout,'dl-weekly');
  assert.equal(validateResponse(res.body,'dl'),res.body);
  assert.throws(()=>validateResponse({...res.body,records:[{...res.body.records[0],resignations:'7'}]},'dl'),/INVALID_RESPONSE/);
});

test('DL weekly UI and charts share week/BU filters, expose incomplete coverage and localize in Vietnamese', context => {
  context.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-05T05:00:00Z') });
  const original={document:globalThis.document,window:globalThis.window};
  const chartConfigs=new Map();
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  globalThis.document=document;
  globalThis.window={dispatchEvent(){},Chart:class {static defaults={font:{}}; constructor(canvas,config){chartConfigs.set(canvas.id,config);} destroy(){}}};
  const data={...mapped(),syncedAt:'2026-12-05T00:00:00Z'};
  const sync={mode:'live',interval:60000,get:()=>({status:'success',data})};
  const render=()=>{document.querySelector('main').innerHTML=renderDL(sync);bindRecruitmentFilters('dl',render);mountDLCharts(sync);};
  const choose=(field,value)=>{
    const select=document.querySelector(`[data-recruit-filter="${field}"]`);
    select.querySelector(`option[value="${value}"]`).selected=true;
    select.dispatchEvent(new DOMEvent('change'));
  };
  try {
    render();
    assert.equal(document.querySelectorAll('.heading-actions [data-refresh="dl"] + .idl-month-filter .idl-filter-icon').length,3);
    assert.equal(document.querySelectorAll('[data-dl-group]').length,3);
    assert.equal(document.querySelector('[data-dl-group="合计"] [data-dl-metric="active"]').textContent,'2,896');
    assert.match(document.querySelector('[data-dl-group="合计"]').textContent,/97.9%/);
    assert.match(document.body.textContent,/6\/7/);
    assert.deepEqual(chartConfigs.get('dl-weekly-flows').data.datasets[0].data,[9,0,13,13,7,2,0]);
    assert.deepEqual(chartConfigs.get('dl-weekly-flows').data.datasets[1].data,[1,2,4,36,18,10,null]);
    choose('group','BU1');
    assert.equal(document.querySelectorAll('[data-dl-group]').length,1);
    assert.deepEqual(chartConfigs.get('dl-weekly-flows').data.datasets[0].data,[0,0,0,0,0,0,0]);
    assert.equal(document.querySelectorAll('.dl-daily-table tbody tr').length,6);
    assert.equal(document.querySelectorAll('.dl-daily-table time').length,7);
    assert.equal(document.querySelector('.dl-daily-table .dl-department').textContent,'BU1');
    assert.equal(document.querySelector('.dl-daily-table tbody tr:nth-child(2) td:last-child').textContent,'');
    choose('week','2026-12-05');
    assert.match(document.querySelector('[data-dl-group="BU1"]').textContent,/—/);
    assert.ok(document.querySelector('[data-chart-box="dl-weekly-flows"] .empty-state'));
    document.querySelector('#reset-recruit-filters').click();
    assert.equal(document.querySelectorAll('[data-dl-group]').length,3);
    setLocale('vi-VN'); render(); localize(document);
    assert.match(document.body.textContent,/Tỷ lệ đạt tuyển dụng/);
    assert.match(document.body.textContent,/Nghỉ việc trong tuần/);
    assert.equal(/\p{Script=Han}/u.test(document.body.textContent),false);
    const dashboard=parseHTML(`<html><body>${renderDashboard(sync,{asOf:'2026-12-05'})}</body></html>`).document;
    assert.deepEqual([...dashboard.querySelectorAll('[data-overview="dl"] .module-data strong')].map(node=>node.textContent),['0','44','—']);
    assert.deepEqual([...dashboard.querySelectorAll('[data-overview="dl-turnover"] .module-data strong')].map(node=>node.textContent),['2.896','71','2,39%']);
  } finally {
    setLocale('zh-CN'); document.querySelector('#reset-recruit-filters')?.click(); destroyCharts();
    if(original.document===undefined)delete globalThis.document;else globalThis.document=original.document;
    if(original.window===undefined)delete globalThis.window;else globalThis.window=original.window;
  }
});


test('weekly pending recruitment uses the weekly hiring plan, independently of staffing gaps',()=>{
  const records=['BU1','BU3'].map((group,index)=>({group,rowType:'snapshot',date:'2026-12-12',budget:1500,active:index?1431:1500,demand:index?200:0,newHires:0,resignations:0}));
  const report=dlWeeklyReport(records,{week:'2026-12-12',asOf:'2026-12-12'});
  assert.equal(report.total.pending,200);assert.equal(report.total.demand,200);assert.equal(report.total.newHires,0);
  const hired=dlWeeklyReport(records.map(row=>({...row,newHires:row.group==='BU3'?35:0})),{week:'2026-12-12',asOf:'2026-12-12'});
  assert.equal(hired.total.pending,165);
  const exceeded=dlWeeklyReport(records.map(row=>({...row,newHires:300})),{week:'2026-12-12',asOf:'2026-12-12'});
  assert.equal(exceeded.total.pending,0);
  const missing=dlWeeklyReport(records.map(row=>({...row,demand:null})),{week:'2026-12-12',asOf:'2026-12-12'});
  assert.equal(missing.total.pending,null);
});

test('DL project blocks read daily actual totals once and retain historical channel-only dates', () => {
  const data = mapSheet([
    ['部门',...values[0].slice(1)], values[1], values[2],
    ['A项目','编制','',940,940],
    ['','在职','',710,710],
    ['','实际入职','直招',null,0],
    ['','','派遣',null,0],
    ['','','劳务',0,0],
    ['','总实际入职','',null,0],
    ['S项目','编制','',2.019,2025],
    ['','在职','',2124,2124],
    ['','入职','',9,23],
    ['','实际入职','直招',null,8],
    ['','','派遣',null,8],
    ['','','劳务',9,2],
    ['','总实际入职','',null,18],
    ['合计','实际入职','',9,23],
  ], config);
  const [,project,total] = data.detail.blocks;
  assert.equal(project.rows[0].values[0],2.019);
  assert.deepEqual(project.rows.slice(3,6).map(row=>row.channel),['直招','派遣','劳务']);
  assert.deepEqual(project.rows.at(-1).values.slice(0,2),[null,18]);
  assert.deepEqual(total.rows[0].values.slice(0,2),[9,23]);
  assert.deepEqual(data.detail.blocks[0].rows[2].values.slice(0,2),[null,0]);
  const report = dlWeeklyReport(data.records,{asOf:'2026-11-30'});
  assert.deepEqual(report.departments,['A项目','S项目']);
  assert.deepEqual(report.groups.map(row => row.active),[710,2124]);
  assert.equal(dlWeeklyReport(data.records,{asOf:'2026-11-30',group:'S项目'}).summary.active,2124);
  assert.equal(report.total.budget,2965);
  assert.deepEqual(report.newHires.slice(0,3),[9,18,null]);
  assert.equal(report.total.newHires,27);
});

test('DL card uses only recorded daily channel counts in the selected department and week', context => {
  context.mock.timers.enable({apis:['Date'], now:Date.parse('2026-12-14T05:00:00Z')});
  const data = mapSheet([
    ['部门','日期','','12月11','12月12','12月13','12月14','12月15'],
    [], [],
    ['A项目','在职','',100,100,100,100],
    ['','实际入职','直招',99,1,null,2,99],
    ['','','派驻',99,0,null,1,99],
    ['','','劳务',99,0,null,0,99],
    ['S项目','在职','',200,200,200,200],
    ['','实际入职','直招',99,1,null,1,99],
    ['','','派遣',99,2,null,0,99],
    ['','','劳务',99,1,null,1,99],
    ['','总实际入职','',99,50,null,50,99],
    ['合计','实际入职','直招',99,99,99,99,99],
  ],config);
  const report = options => dlWeeklyReport(data.records,options);
  assert.deepEqual(report({asOf:'2026-12-13'}).channels.map(c=>c.count),[2,3]);
  assert.deepEqual(report().channels.map(c=>[c.count,c.share]),[[5,.5],[5,.5]]);
  assert.equal(report().summary.newHires,104);
  assert.deepEqual(report({group:'A项目'}).channels.map(c=>c.share),[.75,.25]);
  assert.ok(report({asOf:'2026-12-19'}).channels.every(c=>c.count===null && c.share===null));
  const html = renderDL({mode:'live',interval:60000,get:()=>({status:'success',data})});
  const {document} = parseHTML(html);
  const card = document.querySelector('.dl-hire-channels');
  assert.deepEqual([...document.querySelectorAll('.dl-daily-table tbody.dl-project-s .dl-department')].map(cell=>cell.textContent),['S项目']);
  assert.match(card.textContent,/直招5.*50%.*劳务5.*50%/);
});

test('DL board shows overall progress and keeps department rates above 100% on the chart', context => {
  context.mock.timers.enable({apis:['Date'], now:Date.parse('2026-12-14T05:00:00Z')});
  const data = mapSheet([
    ['部门','日期','','12月14'], [], [],
    ['A项目','编制','',940],['','在职','',710],['','需求','',20],['','实际入职','直招',4],
    ['S项目','编制','',2025],['','在职','',2124],['','需求','',10],['','实际入职','直招',11],
  ],config);
  const {document} = parseHTML(renderDL({mode:'live',get:()=>({status:'success',data})}));
  assert.equal(document.querySelectorAll('.dl-totals article').length,4);
  assert.match(document.querySelector('.dl-totals').textContent,/50%/);
  const department = document.querySelector('[data-dl-group="S项目"]');
  assert.match(department.textContent,/104[.,]9%/);
  assert.match(document.querySelector('.dl-legend').textContent,/满编率/);
  assert.ok(document.querySelector('.dl-totals article:nth-child(3) .dl-hire-channels'));
  assert.equal(document.querySelectorAll('.dl-comparison article').length,1);
  assert.equal(document.querySelectorAll('.dl-plot rect').length,6);
  assert.equal(document.querySelectorAll('.dl-plot circle').length,3);
});

test('recruitment rate includes future planned demand but only observed channel hires in this week', () => {
  const records = ['2026-12-11','2026-12-12','2026-12-14','2026-12-18','2026-12-19'].map((date,i)=>({
    group:'S项目',rowType:'snapshot',date,demand:[999,40,30,20,999][i],
    directHires:[999,1,7,999,999][i],dispatchHires:4,laborHires:1,newHires:100,
  }));
  const {total} = dlWeeklyReport(records,{asOf:'2026-12-14'});
  assert.equal(total.channelHires,18);
  assert.equal(total.demand,90);
  assert.equal(total.recruitmentRate,.2);
  assert.equal(dlWeeklyReport(records.map(r=>({...r,demand:0})),{asOf:'2026-12-14'}).total.recruitmentRate,null);
});
