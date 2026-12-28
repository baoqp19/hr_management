import {test} from 'node:test';
import assert from 'node:assert/strict';
import {talentStats,yearsOf,columns,padRow} from '../js/talent-stats.js';
import {talentDashboard} from '../js/talent-dashboard.js';
import {importTalent} from '../js/talent-excel.js';
import {talentBoard} from '../server/talent.js';

test('existing nine-cell records have unknown recruitment indicators and keep their original data',()=>{
  const legacy=talentBoard.initial;
  const stats=talentStats(legacy);
  assert.equal(stats.total,7);
  assert.equal(stats.graduates,4);
  assert.equal(stats.average,'4.4');
  assert.equal(stats.knownYears,4);
  assert.equal(stats.recontact,null);
  assert.equal(stats.overseas,null);
  assert.equal(stats.looking,null);
  assert.equal(talentBoard.validate(legacy.map(padRow)).length,7);
  assert.equal(talentStats([]).average,null);
  assert.equal(yearsOf('1 năm 6 tháng'),1.5);
  assert.equal(yearsOf('18 tháng'),1.5);
  assert.equal(yearsOf('2020 - 2024'),null);
});

test('count each skill once per applicant, classify highest degrees and respect status choices',()=>{
  const rows=[
    ['A','','Vinh','QE','Đại học Vinh; MBA','','3 năm','SAP, SAP; Excel','','面试中','是','否'],
    ['B','','Vinh','QE','Bachelor of Science','','10年','sap','','备选库','否','否'],
    ['C','','','QA','Đại học Vinh','','','Python','','NG','',''],
  ];
  const stats=talentStats(talentBoard.validate(rows));
  assert.equal(stats.graduates,2);
  assert.equal(stats.recontact,2);
  assert.equal(stats.looking,1);
  assert.equal(stats.overseas,0);
  assert.deepEqual(stats.distribution.map(([,n])=>n),[0,1,0,0,1]);
  assert.deepEqual(stats.skills[0],['SAP',2]);
  assert.deepEqual(stats.roles[0],['QE',2]);
  assert.deepEqual(stats.cities,[['Vinh',2]]);
  assert.throws(()=>talentBoard.validate([[...rows[0].slice(0,11),'unknown']]));
  assert.deepEqual(importTalent([columns,...rows]),rows);
  assert.deepEqual(importTalent([['Họ tên','Số điện thoại','Tiến độ tuyển dụng'],['A','0123456789','Dự phòng']]),[padRow(['A','0123456789']).map((v,i)=>i===9?'备选库':v)]);
  assert.throws(()=>importTalent([['姓名','当前进度'],['A','unknown']]));
});

test('talent overview shows four charts without the insights, progress or skill panels',()=>{
  const html=talentDashboard(talentBoard.initial,7);
  assert.doesNotMatch(html,/人才概览|当前进度分布|能力标签热度/);
  assert.deepEqual([...html.matchAll(/<h3>(.*?)<\/h3>/g)].map(match=>match[1]),
    ['学历分布','应聘岗位分布','工作年限分布','地区分布']);
});

test('dashboard escapes source labels and renders empty filters without invalid widths',()=>{
  const rows=[padRow(['A','','<b>City</b>','<img onerror=1>'])];
  assert.doesNotMatch(talentDashboard(rows,1),/<img|<b>City/);
  assert.doesNotMatch(talentDashboard([],5),/NaN|undefined|Infinity/);
});
