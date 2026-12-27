import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idlMonthContext, idlTrend, recruitmentMonthEnd } from '../js/idl-recruitment-data.js';
import { groupSnapshots, sourceSummary } from '../js/recruitment-data.js';

const request = (group,startDate,metrics={}) => ({group,startDate,isDetail:true,rowType:'snapshot',date:null,demand:4,processing:0,hired:1,pending:3,...metrics});
const data = () => ({layout:'idl-detail',records:[
  request('BU1','2025-12-31'),request('BU1','2026-02-28'),request('BU3','2026-03-01'),
  request('BU3',null),request('BU3','2026-02-30'),
  {group:'BU1',isSubtotal:true,rowType:'snapshot',demand:999,hired:999,pending:999},
  {group:'合计',isTotal:true,rowType:'snapshot',demand:9999,hired:9999,pending:9999},
]});

test('three month trend crosses December, respects BU and leaves missing snapshots empty', () => {
  const trend = idlTrend(data(), '2026-02', 'BU1');
  assert.deepEqual(trend.map(row => row.month), ['2025-12','2026-01','2026-02']);
  assert.deepEqual(trend.map(row => row.demand), [4,4,8]);
  assert.deepEqual(trend.map(row => row.hired), [1,1,2]);
  assert.deepEqual(idlTrend(data(), '2026-03', 'BU3').map(row => row.demand), [null,null,4]);
  const snapshots = {records:[{rowType:'snapshot',date:'2025-12-27',demand:10,hired:8,achievement:.8}]};
  assert.deepEqual(idlTrend(snapshots,'2026-02').map(row => row.achievement), [.8,null,null]);
});

test('month ends include leap day and December, rejecting malformed months', () => {
  assert.equal(recruitmentMonthEnd('2024-02'),'2024-02-29');
  assert.equal(recruitmentMonthEnd('2026-02'),'2026-02-28');
  assert.equal(recruitmentMonthEnd('2026-12'),'2026-12-31');
  for(const value of ['',null,'2026-13','2026-00','2026-2','2026-02-01','0000-01'])assert.equal(recruitmentMonthEnd(value),null);
});

test('monthly totals include earlier years and last day, ignore source totals and undated requests, and retain current counts', () => {
  const input=data(),before=structuredClone(input);
  const result=idlMonthContext(input,{month:'2026-02'});
  assert.equal(result.cutoff,'2026-02-28');assert.equal(result.undated,2);
  assert.deepEqual([result.summary.demand,result.summary.processing,result.summary.hired,result.summary.pending,result.summary.achievement],[8,0,2,6,.25]);
  assert.deepEqual(groupSnapshots(result.records).map(row=>row.group),['BU1']);
  assert.equal(sourceSummary(result.records),result.summary);
  assert.deepEqual(input,before);
  const march=idlMonthContext(input,{month:'2026-03',group:'BU3'});
  assert.equal(march.summary.demand,4);assert.equal(march.undated,2);
});

test('missing metrics stay unknown, genuine zeroes stay zero, and empty periods do not invent an achievement rate', () => {
  const input={layout:'idl-detail',records:[request('BU1','2026-01-01',{hired:null,pending:0})]};
  const result=idlMonthContext(input,{month:'2026-01'});
  assert.equal(result.summary.hired,null);assert.equal(result.summary.pending,0);assert.equal(result.summary.achievement,null);
  const empty=idlMonthContext(input,{month:'2025-12'});
  assert.equal(empty.summary.demand,0);assert.equal(empty.summary.achievement,null);
  assert.equal(idlMonthContext(null,{month:'2026-01'}),null);
  assert.equal(idlMonthContext(input,{month:''}),null);
});

test('snapshot sources select their latest dated supplied total through month end', () => {
  const input={records:[
    {group:'Total',date:'2026-01-31',rowType:'snapshot',isTotal:true,demand:8},
    {group:'Total',date:'2026-02-28',rowType:'snapshot',isTotal:true,demand:12},
  ]};
  assert.equal(idlMonthContext(input,{month:'2026-01'}).summary.demand,8);
  assert.equal(idlMonthContext(input,{month:'2026-02'}).summary.demand,12);
  assert.equal(idlMonthContext(input,{month:'2025-12'}).summary,null);
});
