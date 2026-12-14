import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {completedActivities,renderCompletedActivities,bindCompletedActivities} from '../js/completed-activities.js';
import {moduleStore} from '../js/module-store.js';
import {setLocale,localize} from '../js/i18n.js';
import {today, dateOffset} from '../js/utils.js';
import {dlWeek} from '../js/dl-weekly-data.js';

const entry = patch => ({id:'training-1',module:'training',title:'Training',owner:'HR',date:'2026-11-28',completionDate:'2026-12-03',status:'已完成',photos:[],...patch});
const photo={id:'photo-1',name:'Activity.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkWsAAAAASUVORK5CYII='};

test('report activity box retains all live entries and states the overflow count for the compact export',()=>{
  const saved={entries:moduleStore.entries,loaded:moduleStore.loaded,status:moduleStore.status};
  try {
    setLocale('zh-CN');
    moduleStore.entries=Array.from({length:30},(_,i)=>entry({id:`activity-${i}`,title:`Activity ${i}`}));
    moduleStore.loaded=true;moduleStore.status='ready';
    const {document}=parseHTML(renderCompletedActivities({week:'2026-11-28',asOf:'2026-12-04',reportMode:true}));
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,30);
    assert.match(document.querySelector('.report-activity-count').textContent,/30/);
    assert.match(document.querySelector('.report-activity-more').textContent,/28/);
  } finally {Object.assign(moduleStore,saved);}
});

test('weekly activity report uses completion dates, includes Saturday–Friday and includes ongoing training but excludes ongoing relations, cases and future dates',()=>{
  const rows=[
    entry({id:'sat',completionDate:'2026-11-28'}),
    entry({id:'fri',completionDate:'2026-12-04'}),
    entry({id:'before',completionDate:'2026-11-27'}),
    entry({id:'after',completionDate:'2026-12-05'}),
    entry({id:'pending',status:'进行中'}),
    entry({id:'case',module:'relations',relationSection:'cases',type:'异常'}),
    entry({id:'activity',module:'relations',relationSection:'activities',date:'2026-11-01',completionDate:'2026-12-02'}),
    entry({id:'legacy-training',completionDate:null,updatedAt:'2026-12-03T00:00:00Z'}),
    entry({id:'legacy-activity',module:'relations',type:'员工活动',completionDate:null,date:'2026-12-01'}),
  ];
  const report=completedActivities(rows,{asOf:'2026-12-04'});
  assert.deepEqual(report.rows.map(row=>row.id),['fri','activity','legacy-activity','sat','pending']);
  assert.deepEqual(report.counts,{all:5,training:3,relations:2});
  assert.deepEqual(report.missingDates.map(row=>row.id),['legacy-training']);
  assert.deepEqual(completedActivities(rows,{asOf:'2026-12-04',area:'relations'}).rows.map(row=>row.id),['activity','legacy-activity']);
  assert.equal(completedActivities(rows,{asOf:'2026-12-05'}).rows[0].id,'after');
  assert.deepEqual(completedActivities(rows,{asOf:'2026-12-05',week:'2026-11-28'}).rows.map(row=>row.id),report.rows.map(row=>row.id));
  assert.equal(completedActivities(rows,{asOf:'2026-11-30',week:'2026-11-28'}).rows.length,2);
});

test('completed activity weeks handle year boundaries and show all matching records, without truncating to five',()=>{
  const rows=Array.from({length:9},(_,index)=>entry({id:`activity-${index}`,completionDate:index%2 ? '2026-12-26' : '2027-01-01'}));
  const report=completedActivities(rows,{asOf:'2027-01-01'});
  assert.equal(report.start,'2026-12-26');assert.equal(report.end,'2027-01-01');
  assert.equal(report.rows.length,9);
  assert.equal(completedActivities(rows,{asOf:'2027-01-02'}).rows.length,0);
  assert.equal(completedActivities([entry({completionDate:'bad'})],{asOf:'2027-01-02'}).missingDates.length,1);
});

test('ongoing training is current-report-only, has no completion date, and ongoing relations never enter activities',()=>{
  const rows=[
    entry({id:'ongoing',status:'进行中',date:null,completionDate:null}),
    entry({id:'relation-ongoing',module:'relations',relationSection:'activities',status:'进行中'}),
    entry({id:'planned',status:'待开展'}),
  ];
  const before=JSON.stringify(rows);
  const saturday=completedActivities(rows,{asOf:'2026-12-05',week:'2026-11-28'});
  assert.deepEqual(saturday.rows.map(row=>row.id),['ongoing']);
  assert.equal(saturday.rows[0].completedOn,null);
  assert.equal(saturday.missingDates.length,0);
  assert.equal(completedActivities(rows,{asOf:'2026-12-06',week:'2026-11-28'}).rows.length,0);
  assert.deepEqual(completedActivities(rows,{asOf:'2026-12-06',week:'2026-12-05'}).rows.map(row=>row.id),['ongoing']);
  assert.equal(JSON.stringify(rows),before);
});

test('dashboard completed activity table filters by area and week, escapes content, views photos and refreshes saved data',()=>{
  const original={entries:moduleStore.entries,status:moduleStore.status,loaded:moduleStore.loaded,error:moduleStore.error,load:moduleStore.load};
  const oldDocument=globalThis.document;
  const {document,Event:DOMEvent}=parseHTML('<html><body><main></main></body></html>').window;
  globalThis.document=document;
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{
    const element=create(name,...args);
    if(name==='dialog') {
      element.showModal=()=>element.setAttribute('open','');
      element.close=()=>{element.removeAttribute('open');element.dispatchEvent(new DOMEvent('close'));};
    }
    return element;
  };
  const current=dlWeek(today());
  let refreshes=0;
  Object.assign(moduleStore,{loaded:true,status:'ready',error:'',entries:[
    entry({id:'current-training',title:'<img src=x onerror=alert(1)>',completionDate:today(),photos:[photo]}),
    entry({id:'current-activity',module:'relations',relationSection:'activities',completionDate:today()}),
    entry({id:'old-training',completionDate:dateOffset(-1,current.start)}),
    entry({id:'missing-date',completionDate:null}),
  ],load:()=>{refreshes++;return Promise.resolve();}});
  const render=()=>{document.querySelector('main').innerHTML=renderCompletedActivities();bindCompletedActivities(render);};
  const pickWeek=start=>{
    const select=document.querySelector('[data-completed-week]');
    select.querySelector(`[value="${start}"]`).selected=true;select.dispatchEvent(new DOMEvent('change'));
  };
  try {
    render();
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,2);
    assert.equal(document.querySelectorAll('img').length,1);
    assert.match(document.querySelector('[data-completed-entry="current-training"]').textContent,/<img src=x onerror=alert\(1\)>/);
    assert.deepEqual([...document.querySelectorAll('th')].map(node=>node.textContent),['领域','活动名称','负责人','完成日期','状态','活动照片']);
    assert.equal(document.querySelector('[data-completed-entry="current-training"] td:nth-child(5) .tag').classList.contains('green'),true);
    document.querySelector('[data-completed-area="relations"]').click();
    assert.deepEqual([...document.querySelectorAll('[data-completed-entry]')].map(node=>node.dataset.completedEntry),['current-activity']);
    document.querySelector('[data-completed-area=""]').click();
    document.querySelector('[data-activity-photo]').click();
    assert.equal(document.querySelector('.activity-photo-viewer img').src,photo.dataUrl);
    document.querySelector('.activity-photo-viewer button').click();assert.equal(document.querySelector('.activity-photo-viewer'),null);
    pickWeek(dlWeek(dateOffset(-1,current.start)).start);
    assert.deepEqual([...document.querySelectorAll('[data-completed-entry]')].map(node=>node.dataset.completedEntry),['old-training']);
    pickWeek(current.start);
    moduleStore.entries[0].owner='Updated DRI';render();
    assert.match(document.querySelector('[data-completed-entry="current-training"]').textContent,/Updated DRI/);
    document.querySelector('[data-completed-refresh]').click();assert.equal(refreshes,1);
    setLocale('vi-VN');render();localize(document);
    assert.match(document.querySelector('main').textContent,/Hoạt động trong tuần/);
    assert.deepEqual([...document.querySelectorAll('th')].map(node=>node.textContent),['Mảng','Tên hoạt động','Người phụ trách','Ngày hoàn thành','Trạng thái','Ảnh hoạt động']);
    const before=JSON.stringify(moduleStore.entries);
    document.querySelector('main').innerHTML=renderCompletedActivities({week:current.start,reportMode:true});bindCompletedActivities(render);
    assert.equal(document.querySelectorAll('.completed-activity-grid > .completed-activity-card').length,2);
    assert.equal(document.querySelector('.completed-activities-table'),null);
    assert.equal(document.querySelectorAll('.completed-activity-grid img').length,1);
    assert.match(document.querySelector('[data-completed-entry="current-training"] h3').textContent,/<img src=x onerror=alert\(1\)>/);
    assert.equal(JSON.stringify(moduleStore.entries),before);
    document.querySelector('[data-activity-photo]').click();
    assert.equal(document.querySelector('.activity-photo-viewer img').src,photo.dataUrl);
    moduleStore.entries=[];moduleStore.loaded=false;render();
    assert.equal(document.querySelector('.activity-photo-viewer'),null);
    assert.equal(document.querySelectorAll('[data-completed-entry]').length,0);
    assert.match(document.querySelector('main').textContent,/Đang tải/);
    moduleStore.status='error';render();assert.match(document.querySelector('main').textContent,/Chưa tải được hoạt động/);
  } finally {
    setLocale('zh-CN');Object.assign(moduleStore,original);
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});
