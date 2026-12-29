import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mapSheet } from '../server/data-mapper.js';
import { getSheetConfig } from '../config/sheets.config.js';
import { sourceSummary, groupSnapshots, filterRecords } from '../js/recruitment-data.js';
import { validateResponse } from '../js/api.js';
import { renderIDL, mountIDLCharts, renderIDLPositions, bindIDLRecruitment, closeIDLPositions } from '../js/idl-recruitment.js';
import { bindRecruitmentFilters } from '../js/recruitment-ui.js';
import { updateLeavers } from '../js/idl-overview.js';
import { turnoverImportStore } from '../js/turnover-import-store.js';
import { closeTurnoverDialogs } from '../js/turnover-import-ui.js';
import { destroyCharts } from '../js/charts.js';
import { setLocale, localize } from '../js/i18n.js';

const headers = ['BU', '部门', '课别', '岗位', '职级', '招募需求', '流程中', '已入职', '待招募', '招募达成率', '增补单号', '开始日期'];
const values = [headers,
  ['BU1', '品质', '品保', 'Engineer', '4级', 8, 0, 8, 0, 1, 'REQ-1', 46139],
  ['', '', '', '', '', 2, 1, 0, 1, .5, 'REQ-2', '2026//6/12'],
  ['小计', '', '', '', '', 10, 1, 8, 1, .9],
  ['BU3', '运营', '仓储', 'Specialist', '5级', 4, 0, 2, 2, .5, 'REQ-3', '2026/7/10'],
  ['小计', '', '', '', '', 4, 0, 2, 2, .5],
  ['合计', '', '', '', '', 14, 1, 10, 3, .79],
];
const config = getSheetConfig('idl', {});

test('IDL combines demand and hires with the supplied achievement percentage on a separate axis', () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  let chartConfig;
  globalThis.window = { Chart: class {
    static defaults = { font: {} };
    constructor(canvas, options) { chartConfig = options; }
    destroy() {}
  } };
  try {
    for (const layout of ['idl-detail', undefined]) {
      const data = { ...mapSheet(values, config), layout };
      const sync = { mode: 'live', interval: 60000, get: () => ({ status: 'success', data }) };
      globalThis.document = parseHTML(`<html><body>${renderIDL(sync)}</body></html>`).document;
      assert.deepEqual([...document.querySelectorAll('canvas')].map(canvas=>canvas.id), ['idl-headcount']);
      assert.equal(document.querySelector('#idl-trend, .idl-scope'), null);
      assert.ok(document.querySelector('.idl-ring'));
      assert.equal(document.querySelectorAll('.heading-actions [data-refresh="idl"] + .idl-month-filter .idl-filter-icon').length,4);
      assert.equal(document.querySelector('#idl-demand, #idl-rate, #idl-progress'), null);
      mountIDLCharts(sync);
      const [demand, hires, achievement] = chartConfig.data.datasets;
      assert.deepEqual(demand.data, [10, 4]);
      assert.deepEqual(hires.data, [8, 2]);
      // Source rate is 90%, even though 8 hires / 10 demand would give 80%.
      assert.deepEqual(achievement.data, [90, 50]);
      assert.equal(achievement.label, '招募达成率');
      assert.equal(achievement.type, 'line');
      assert.equal(achievement.yAxisID, 'achievement');
      assert.equal(achievement.spanGaps, false);
      assert.equal(chartConfig.options.scales.achievement.position, 'right');
      assert.equal(chartConfig.options.scales.achievement.ticks.callback(90), '90%');
      assert.equal(chartConfig.options.plugins.tooltip.callbacks.label({ dataset: achievement, parsed: { y: 90 } }), '招募达成率: 90%');
      const snapshots = data.records.filter(row => !row.isDetail && !row.isTotal);
      snapshots[0].achievement = null;
      snapshots[1].achievement = 0;
      mountIDLCharts(sync);
      assert.deepEqual(chartConfig.data.datasets[2].data, [null, 0]);
      assert.equal(document.querySelector('.recruitment-data-panel'), null);
    }
  } finally {
    destroyCharts();
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test('IDL detail layout keeps merged labels, source subtotals and supplied completion rates', () => {
  const mapped = mapSheet(values, config);
  assert.equal(mapped.layout, 'idl-detail');
  assert.deepEqual(mapped.warnings, []);
  assert.equal(mapped.records.length, 6);
  const second = mapped.records[1];
  assert.equal(second.group, 'BU1');
  assert.equal(second.department, '品质');
  assert.equal(second.position, 'Engineer');
  assert.equal(second.processing, 1);
  assert.equal(second.hired, 0);
  assert.equal(second.startDate, '2026-06-12');
  assert.equal(second.isDetail, true);
  assert.equal(sourceSummary(mapped.records).demand, 14);
  assert.equal(sourceSummary(mapped.records).achievement, .79);
  assert.deepEqual(groupSnapshots(mapped.records).map(row => [row.group, row.demand]), [['BU1', 10], ['BU3', 4]]);
  assert.equal(sourceSummary(filterRecords(mapped.records, { group: 'BU1' })).demand, 10);
  assert.deepEqual(filterRecords(mapped.records, { from: '2026-06-01', to: '2026-06-30' }).map(row => row.requisition), ['REQ-2']);
  // Requisition start dates do not trim the overall report to the latest request.
  assert.equal(sourceSummary(mapped.records).hired, 10);
});

test('IDL details never invent a total, reuse labels across BU blocks or replace missing metrics with zero', () => {
  const mapped = mapSheet([headers, values[1], ['BU3', '', '', '', '', '', 0, '', 0, ''], ['小计', '', '', '', '', 0, 0, 0, 0, 0]], config);
  assert.equal(mapped.records[1].department, null);
  assert.equal(mapped.records[1].position, null);
  assert.equal(mapped.records[1].demand, null);
  assert.equal(mapped.records[1].processing, 0);
  assert.equal(mapped.records[1].achievement, null);
  assert.equal(sourceSummary(mapped.records), null);
  assert.equal(sourceSummary(mapSheet(values.slice(0, 3), config).records), null);
  const noGroup = mapSheet([headers, ['', '', '', 'Engineer', '', 1, 0, 0, 1, 0]], config);
  assert.equal(noGroup.records.length, 0);
  assert.ok(noGroup.warnings.includes('ROW_WITHOUT_GROUP'));
  assert.throws(() => mapSheet([[...headers, '招募需求']], config), /AMBIGUOUS/);
  const differentPosition = [...values[2]];
  differentPosition[3] = 'Other engineer';
  assert.equal(mapSheet([headers, values[1], differentPosition], config).records[1].grade, '4级');
});

test('IDL open positions use only named detail requests with explicit remaining vacancies and follow current filters', () => {
  const mapped = mapSheet(values, config);
  const closed = mapped.records[0];
  const open = mapped.records[1];
  const otherBU = mapped.records[3];
  open.position = '<img src=x onerror=alert(1)>';
  const records = [...mapped.records,
    {...closed, position:'Missing vacancy count', pending:null},
    {...closed, position:'Unknown vacancy count', pending:'3'},
    {...closed, position:'', pending:5},
    {...closed, position:'Negative vacancy count', pending:-1},
    {...mapped.records[2], position:'Subtotal must not appear', pending:10},
  ];
  const render = records => {
    const sync={mode:'live',interval:60000,get:()=>({status:'success', data:{...mapped,records}})};
    const page=parseHTML(`<html><body>${renderIDL(sync)}</body></html>`).document;
    assert.equal(page.querySelector('.idl-open-positions'),null);
    assert.ok(page.querySelector('[data-idl-open-positions]'));
    return parseHTML(`<html><body>${renderIDLPositions(records)}</body></html>`).document.body;
  };
  const panel=render(records);
  assert.equal(panel.querySelectorAll('tbody tr').length,2);
  assert.equal(panel.querySelectorAll('img').length,0);
  assert.match(panel.textContent, /<img src=x onerror=alert\(1\)>/);
  assert.match(panel.textContent, /Specialist/);
  assert.equal(panel.querySelector('tbody tr td:last-child').textContent,'1');
  assert.equal(render(filterRecords(records,{group:'BU3'})).querySelectorAll('tbody tr').length,1);
  const dateFiltered=render(filterRecords(records,{from:'2026-07-01',to:'2026-07-31'}));
  assert.match(dateFiltered.textContent,/Specialist/);
  assert.doesNotMatch(dateFiltered.textContent,/REQ-2/);
  const emptyPanel=render([closed,{...otherBU,pending:0}]);
  assert.equal(emptyPanel.querySelectorAll('tbody tr').length,0);
  assert.ok(emptyPanel.querySelector('.empty-state'));
  setLocale('vi-VN');
  try {
    localize(panel);
    assert.match(panel.textContent,/Bộ phận/);
    assert.match(panel.textContent,/Vị trí/);
    assert.match(panel.textContent,/Cấp bậc/);
    assert.match(panel.textContent,/Còn cần tuyển/);
    assert.match(panel.textContent,/2 yêu cầu đang tuyển/);
  } finally { setLocale('zh-CN'); }
});

test('IDL month, group and reset share KPI/chart/drilldown data; dialog refreshes and clears on leaving', async (ctx) => {
  const original = { document:globalThis.document, window:globalThis.window };
  const mapped = mapSheet(values, config);
  const sync = {mode:'live',interval:60000,get:()=>({status:'success',data:mapped})};
  const charts = new Map();
  globalThis.document = parseHTML('<html><body><div id="view"></div></body></html>').document;
  globalThis.window = {dispatchEvent(){},Chart:class {
    static defaults={font:{}};
    constructor(canvas,config){charts.set(canvas.id,config);}
    destroy(){}
  }};
  const create = document.createElement.bind(document);
  document.createElement = name => {
    const element = create(name);
    if(name==='dialog') {
      element.showModal=()=>{element.open=true;};
      element.close=()=>{element.open=false;};
    }
    return element;
  };
  const render = () => {
    document.querySelector('#view').innerHTML=renderIDL(sync);
    bindRecruitmentFilters('idl',render);bindIDLRecruitment(sync);mountIDLCharts(sync);
  };
  const change = (key,value) => {
    const field=document.querySelector(`[data-recruit-filter="${key}"]`);
    if(field.tagName==='SELECT')Object.defineProperty(field,'value',{configurable:true,value});
    else field.value=value;
    field.dispatchEvent(new document.defaultView.Event('change'));
  };
  try {
    render();
    assert.equal(document.querySelector('input[type="date"]'),null);
    assert.equal(document.querySelectorAll('.idl-summary-grid .kpi-card').length,5);
    change('month','2026-06');
    assert.deepEqual(charts.get('idl-headcount').data.datasets[0].data,[10]);
    assert.deepEqual(charts.get('idl-headcount').data.datasets[1].data,[8]);
    assert.match(document.querySelector('.idl-month-note').textContent,/2026\/06\/30/);
    document.querySelector('[data-idl-open-positions]').click();
    const dialog=document.querySelector('#idl-positions-dialog');
    assert.equal(dialog.open,true);
    assert.equal(dialog.querySelectorAll('tbody tr').length,1);
    assert.match(dialog.textContent,/Engineer/);
    assert.doesNotMatch(dialog.textContent,/Specialist/);
    assert.deepEqual([...dialog.querySelectorAll('thead th')].map(cell=>cell.textContent),['BU','部门','岗位','职级','待招募']);
    // Automatic refresh updates the open dialog, rather than retaining stale rows.
    mapped.records[1].pending=0;render();
    assert.equal(dialog.open,true);assert.equal(dialog.querySelectorAll('tbody tr').length,0);
    mapped.records[1].pending=1;
    change('month','2026-07');change('group','BU3');
    ctx.mock.method(turnoverImportStore,'month',async month => ({
      month,start:month+'-01',end:month+'-31',coveredDays:7,totalDays:31,
      records:[{group:'BU3',resignations:1}],
      leavers:[{group:'BU1',name:'Other'},{group:'BU3',name:'An',department:'R&D',supervisor:'Minh',grade:'G4',reason:'Private'}]
    }));
    await updateLeavers();
    assert.equal(document.querySelector('.idl-summary-grid .kpi-red .kpi-value').textContent,'1');
    document.querySelector('[data-idl-leavers]').click();
    const details=document.querySelector('#turnover-details');
    assert.equal(details.open,true);
    assert.deepEqual([...details.querySelectorAll('tbody td')].map(cell=>cell.textContent),['An','R&D','Minh','G4']);
    closeTurnoverDialogs();
    assert.deepEqual(charts.get('idl-headcount').data.datasets[0].data,[4]);
    assert.match(dialog.textContent,/Specialist/);assert.doesNotMatch(dialog.textContent,/Engineer/);
    document.querySelector('[data-idl-positions-close]').click();assert.equal(dialog.open,false);
    document.querySelector('[data-idl-open-positions]').click();assert.equal(dialog.open,true);
    setLocale('vi-VN');render();localize(document);
    assert.match(dialog.textContent,/Các vị trí còn cần tuyển/);
    assert.match(document.querySelector('.idl-month-note').textContent,/Cộng dồn/);
    document.querySelector('#reset-recruit-filters').click();
    assert.equal(document.querySelector('[data-recruit-filter="month"]').value,'');
    assert.deepEqual(charts.get('idl-headcount').data.datasets[0].data,[10,4]);
    closeIDLPositions();assert.equal(document.querySelector('#idl-positions-dialog'),null);
  } finally {
    document.querySelector('#reset-recruit-filters')?.click();closeIDLPositions();
    setLocale('zh-CN');destroyCharts();
    for(const key of ['document','window']) if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];
  }
});

test('detail API data and bilingual IDL summary remain available without the detail panel', () => {
  const mapped = mapSheet(values, config);
  mapped.records[0].position = '<img src=x onerror=alert(1)>';
  const data = { ...mapped, module: 'idl', source: 'google-sheets', syncedAt: new Date().toISOString() };
  assert.equal(validateResponse(data, 'idl'), data);
  assert.throws(() => validateResponse({ ...data, records: [{ ...mapped.records[0], processing: '1' }] }, 'idl'));
  const sync = { mode: 'live', interval: 60000, get: () => ({ status: 'success', data }) };
  const doc = parseHTML(`<html><body>${renderIDL(sync)}</body></html>`).document;
  assert.equal(doc.querySelector('.recruitment-data-panel'), null);
  assert.ok(doc.querySelector('.idl-summary-grid'));
  assert.equal(doc.querySelectorAll('img').length, 0);
  assert.match(doc.body.textContent, /流程中/);
  assert.equal(doc.querySelector('#jd-title').textContent, 'IDL岗位职责库');
  setLocale('vi-VN');
  try {
    localize(doc);
    assert.match(doc.body.textContent, /Đã nhận việc/);
    assert.equal(doc.querySelector('#jd-title[data-no-translate]').textContent, 'IDL岗位职责库');
    const walker = doc.createTreeWalker(doc, 4);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement?.closest('[data-source-content], #jd-title')) assert.equal(/\p{Script=Han}/u.test(node.nodeValue), false, node.nodeValue);
    }
  } finally { setLocale('zh-CN'); }
});
