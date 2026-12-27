import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {validateModuleEntry} from '../js/module-model.js';
import {ModuleStore, moduleStore} from '../js/module-store.js';
import {renderCompletedActivities} from '../js/completed-activities.js';
import {createModuleHandler} from '../server/module-handler.js';
import {createReportSnapshot} from '../js/report-image.js';

const project = (extra={}) => ({id:'project-1',module:'projects',title:'<Project>',owner:'Owner',progress:45,
  deadline:'2026-12-31',status:'进行中',revision:null,...extra});

test('projects validate progress, require an unfinished deadline and round-trip through shared API',async()=>{
  for(const extra of [{progress:-1},{progress:101},{progress:2.5},{deadline:''},{deadline:'2026-02-30'}])
    assert.throws(()=>validateModuleEntry(project(extra)));
  assert.equal(validateModuleEntry(project({progress:100,deadline:''})).status,'已完成');
  let saved;
  const handler=createModuleHandler({env:{DATA_MODE:'live'},requireUser:async()=>{},
    database:{get:async()=>({entry:null,etag:'v1'}),put:async entry=>{saved=entry;},list:async()=>[saved]}});
  const res=()=>({setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
  const put=res();await handler({method:'PUT',headers:{'content-type':'application/json'},body:project()},put);
  assert.equal(put.code,201);assert.equal(saved.progress,45);assert.equal(saved.deadline,'2026-12-31');
  const get=res();await handler({method:'GET'},get);assert.equal(get.body.entries[0].title,'<Project>');
});

test('projects persist across demo reloads and updates retain revision checks',async()=>{
  const data=new Map();const storage=()=>({getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)});
  const first=new ModuleStore({storage});await first.load();await first.save(project());
  const second=new ModuleStore({storage});await second.load();
  const row=second.rows('projects')[0];assert.equal(row.progress,45);
  await second.save({...row,progress:100,deadline:null});
  assert.equal(second.rows('projects')[0].status,'已完成');
  await assert.rejects(second.save({...row,progress:50}));
});

test('empty activity reports show projects in the dashboard and PNG snapshot; activities take priority',()=>{
  const previous={entries:moduleStore.entries,loaded:moduleStore.loaded,status:moduleStore.status};
  try {
    moduleStore.loaded=true;moduleStore.status='ready';
    moduleStore.entries=[project(),project({id:'project-2',progress:100}),project({id:'project-3'})];
    const html=renderCompletedActivities({week:'2026-12-19',asOf:'2026-12-25',reportMode:true,reportArea:'relations'});
    const {document}=parseHTML(`<html><body><section id="overview">${html}</section><section id="report"></section></body></html>`);
    assert.equal(document.querySelectorAll('[data-project]').length,3);
    assert.equal(document.querySelector('[data-project="project-1"] h3').textContent,'<Project>');
    assert.equal(document.querySelector('[data-project="project-1"]').textContent.includes('45%'),true);
    assert.equal(document.querySelector('.project-report-grid').textContent.includes('预计完成日期'),false);
    assert.equal(document.querySelector('.project-report-grid').textContent.includes('已完成'),false);
    assert.equal(document.querySelector('.project-report-grid').textContent.includes('2026'),false);
    assert.equal(document.querySelector('[data-project="project-2"]').textContent.includes('2026'),false);
    const snapshot=createReportSnapshot({overview:document.querySelector('#overview'),report:document.querySelector('#report'),week:{start:'2026-12-19',end:'2026-12-25'}},document);
    assert.equal(snapshot.querySelectorAll('[data-project]').length,3);
    assert.equal(snapshot.querySelector('.project-report-grid').textContent.includes('预计完成日期'),false);
    assert.equal(snapshot.querySelector('.project-report-grid').textContent.includes('已完成'),false);
    moduleStore.entries.push({id:'activity',module:'relations',relationSection:'activities',title:'Activity',status:'已完成',date:'2026-12-24',owner:'Owner'});
    assert.equal(renderCompletedActivities({week:'2026-12-19',asOf:'2026-12-25',reportMode:true,reportArea:'relations'}).includes('data-project='),false);
  } finally {Object.assign(moduleStore,previous);}
});
