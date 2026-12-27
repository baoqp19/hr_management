import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {eventWeek,eventEntry,workbookEvents} from '../js/relations-events-model.js';
import {ModuleStore,moduleStore} from '../js/module-store.js';
import {renderBasicModule} from '../js/modules.js';
import {bindEvents,resetEvents} from '../js/relations-events.js';
import {setLocale} from '../js/i18n.js';
import {today,dateOffset} from '../js/utils.js';

const entry=(kind,date,employeeId='A')=>eventEntry(kind,{date,employeeId});
test('Monday through Sunday across years, distinct employees and undated events',()=>{
  const rows=['injury','penalty'].flatMap(kind=>[
    entry(kind,'2025-12-28'),entry(kind,'2025-12-29'),entry(kind,'2026-01-04',' a '),
    entry(kind,'2026-01-01','B'),entry(kind,'2026-01-05'),entry(kind,'')
  ]);
  for(const day of ['2025-12-29','2026-01-04']) {
    const week=eventWeek(rows,day);
    assert.equal(week.start,'2025-12-29');
    assert.equal(week.end,'2026-01-04');
    for(const kind of ['injury','penalty']){
      assert.equal(week[kind].weekly.length,3);
      assert.equal(week[kind].people,2);
      assert.equal(week[kind].pending.length,1);
    }
  }
});
test('monthly workbook preserves repeated events and stable IDs, invalid dates wait for completion',async()=>{
  const sheets=[
    {name:'工伤',rows:[['事发日期 ','工号 '],[46037,'001'],[46037,'001']]},
    {name:'奖惩',rows:[['奖惩日期','工号'],['invalid','002'],[null,null]]}
  ];
  const records=await workbookEvents({sheets});
  assert.deepEqual(records,await workbookEvents({sheets}));
  assert.equal(new Set(records.map(r=>r.id)).size,3);
  assert.equal(records[2].date,null);
  assert.equal(eventWeek(records,records[0].date).injury.people,1);
});
test('store updates counts on add, edit, delete, and reload',async()=>{
  const data=new Map();
  const store=new ModuleStore({storage:()=>({getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)})});
  await store.load();
  const counts=()=>eventWeek(store.rows('relations')).penalty;
  const saved=await store.save(entry('penalty',null));
  assert.equal(counts().pending.length,1);
  const edited=await store.save({...saved,date:today()});
  assert.equal(counts().weekly.length,1);
  await store.load({refresh:true});
  assert.equal(counts().people,1);
  await store.remove(edited);
  assert.equal(counts().people,0);
});
test('relations page shows four weekly cards, Vietnamese pending label and week navigation',()=>{
  const previous=globalThis.document;
  try {
    setLocale('vi-VN');
    moduleStore.loaded=true;
    moduleStore.status='ready';
    moduleStore.entries=[entry('penalty',null),entry('injury',today()),{...entry('injury',today()),name:'Nguyễn An'},entry('penalty',dateOffset(7))];
    const render=()=>{
      globalThis.document=parseHTML('<html><body>'+renderBasicModule('relations')+'</body></html>').document;
      bindEvents(render);
    };
    const values=()=>Array.from(document.querySelectorAll('.event-stats .kpi-value'),n=>n.textContent).slice(0,4);
    render();
    assert.equal(document.querySelectorAll('.event-stats .kpi-grid > .kpi-card').length,7);
    assert.equal(document.querySelector('[data-basic-module="relations"] .mode-strip, .page-heading p'),null);
    assert.deepEqual(values(),['2','1','0','0']);
    assert.match(document.body.textContent,/Chờ bổ sung thông tin/);
    assert.equal(document.querySelector('[data-event-all]'),null);
    const weeklyRows=kind=>Array.from(document.querySelectorAll(`[data-event-panel="${kind}"] > .event-rows [data-event-row]`)).filter(row=>!row.hidden);
    assert.equal(weeklyRows('injury').length,2);
    assert.equal(weeklyRows('penalty').length,0);
    const panel=document.querySelector('[data-event-panel="injury"]');
    for(const button of panel.querySelectorAll('button')){
      assert.ok(button.getAttribute('aria-label'));
      assert.equal(button.textContent.trim(),'');
    }
    panel.querySelector('[data-event-search]').click();
    const search=panel.querySelector('[data-event-query]');
    assert.equal(search.hidden,false);
    search.value='nguyen';
    search.oninput();
    assert.equal(weeklyRows('injury').length,1);
    assert.deepEqual(values(),['2','1','0','0']);
    document.querySelector('[data-event-action="next"]').click();
    assert.deepEqual(values(),['0','0','1','1']);
    assert.equal(weeklyRows('penalty').length,1);
    assert.equal(weeklyRows('injury').length,0);
    document.querySelector('[data-event-action="today"]').click();
    assert.deepEqual(values(),['2','1','0','0']);
    assert.equal(weeklyRows('injury').length,2);
    document.querySelector('[data-event-action="latest"]').click();
    assert.deepEqual(values(),['0','0','1','1']);
    assert.equal(weeklyRows('penalty').length,1);
    document.querySelector('[data-event-action="history"]').click();
    assert.equal(document.querySelector('[data-event-action="history"]').getAttribute('aria-pressed'),'true');
    assert.deepEqual(values(),['2','1','1','1']);
    assert.equal(weeklyRows('injury').length,2);
    assert.equal(weeklyRows('penalty').length,1);
    document.querySelector('[data-event-action="history"]').click();
    assert.deepEqual(values(),['0','0','1','1']);
  } finally {
    resetEvents();moduleStore.clear();setLocale('zh-CN');globalThis.document=previous;
  }
});
