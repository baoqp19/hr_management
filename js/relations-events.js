import {moduleStore as store} from './module-store.js';
import {eventSections} from './module-model.js';
import {eventPeriod,eventWeek,eventEntry,workbookEvents} from './relations-events-model.js';
import {readTurnoverFile} from './turnover-file-reader.js';
import {dateOffset,dateLabel,today,icon,kpi,escapeHtml as e} from './utils.js';
import {t} from './i18n.js';

const labels={
  injury:['工伤管理表','事发日期','事故类别'],
  penalty:['惩处管理表','奖惩日期','处分类型']
};
let historyMode=false, selected='', queries={}, draft=null, feedback='';
export function resetEvents() {historyMode=false;selected='';queries={};draft=null;feedback='';}
const week=()=>eventWeek(store.rows('relations'),selected||today());
function displayedEvents(){
  if(!historyMode)return week();
  const data=eventPeriod(store.rows('relations'),{start:'2000-01-01',end:'2099-12-31'});
  for(const section of eventSections)data[section].weekly.sort((a,b)=>b.date.localeCompare(a.date));
  return data;
}
const latestDate=()=>store.rows('relations').reduce((last,row)=>
  eventSections.includes(row.relationSection) && row.date>last ? row.date : last,'');
const disabled=()=>store.status==='ready'?'':'disabled';
const action=(key,title,symbol)=>`<button type="button" class="btn btn-light" data-event-action="${key}" aria-label="${e(t(title))}" title="${e(t(title))}">${icon(symbol)}</button>`;

export function eventStats(otherCards='') {
  const {start,end,injury,penalty}=displayedEvents();
  const latest=latestDate();
  const metrics=[
    ['本周工伤事故数',injury.weekly.length,'bandaid-fill','red'],
    ['本周工伤人数',injury.people,'people-fill','orange'],
    ['本周惩处记录数',penalty.weekly.length,'clipboard-check-fill','blue'],
    ['本周受惩处人数',penalty.people,'person-badge-fill','orange']
  ];
  return `<section class="event-stats">
    <div class="panel-head relations-summary-heading"><h2>${t(historyMode?'工伤与惩处全部记录':'工伤与惩处周统计')}</h2>
      <div class="relations-summary-controls">
        ${action('prev','上一周','chevron-left')}
        <label class="event-period">${icon('calendar-week')}${historyMode?t('全部日期'):dateLabel(start)+' – '+dateLabel(end)}
          <input type="date" min="2000-01-01" max="2099-12-31" data-event-date aria-label="${t('选择周内日期')}" value="${historyMode?'':selected||today()}">
        </label>
        ${action('next','下一周','chevron-right')}
        ${action('today','本周','calendar-check')}
        <button type="button" class="btn ${historyMode?'btn-primary':'btn-light'}" data-event-action="history" aria-pressed="${historyMode}" ${hint(historyMode?'返回周统计':'查看全部记录')}>${icon('calendar-range')}</button>
        ${latest ? action('latest',t('最近有记录的一周')+' · '+dateLabel(latest),'clock-history') : ''}
      </div>
    </div>
    <div class="kpi-grid summary-cards" aria-live="polite">${metrics.map(([label,n,symbol,color])=>kpi({label:t(historyMode?label.replace('本周','累计'):label),value:store.loaded?n:'—',icon:symbol,color,meta:null})).join('')}${otherCards}</div>
  </section>`;
}

function editor(section) {
  const [,date,detail]=labels[section];
  const field=(key,title,props)=>`<label>${t(title)}<input class="form-control" name="${key}" ${props} value="${e(draft[key]||'')}"></label>`;
  return `<form data-event-form class="event-form">
    ${field('date',date,'type="date" min="2000-01-01" max="2099-12-31"')}
    ${field('employeeId','工号','required maxlength="80"')}
    ${field('name','姓名','maxlength="120"')}
    ${field('detail',detail,'maxlength="2000"')}
    <button class="btn btn-primary" ${hint('保存')} ${disabled()}>${icon('check-lg')}</button>
    ${action('cancel','取消','x-lg')}
  </form>`;
}


const hint=label=>`title="${t(label)}" aria-label="${t(label)}"`;
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();

function eventRows(rows,date,detail) {
  return `<div class="table-responsive event-rows"><table class="table"><thead><tr>
    ${[date,'工号','姓名',detail,'操作'].map(label=>`<th>${t(label)}</th>`).join('')}
  </tr></thead><tbody>${rows.map(row=>`<tr data-event-row>
    <td class="date-cell">${row.date?dateLabel(row.date):`<span class="badge text-bg-warning">${t('待补充信息')}</span>`}</td>
    ${[row.employeeId,row.name,row.detail].map(v=>`<td data-user-content>${e(v||'—')}</td>`).join('')}
    <td class="text-nowrap"><button class="btn btn-sm btn-light" data-event-edit="${row.id}" ${hint('编辑')} ${disabled()}>${icon('pencil')}</button>
    <button class="btn btn-sm btn-light" data-event-delete="${row.id}" ${hint('删除')} ${disabled()}>${icon('trash')}</button></td>
  </tr>`).join('')}<tr data-event-empty ${rows.length?'hidden':''}><td colspan="5" class="text-center">${t(rows.length?'暂无记录':'无')}</td></tr></tbody></table></div>`;
}

function table(section,data) {
  const [title,date,detail]=labels[section];
  const open=queries[section]!==undefined;
  return `<section class="panel mb-4" data-event-panel="${section}">
    <div class="panel-head flex-wrap gap-2"><h2>${t(title)}</h2>
      <div class="d-flex gap-2 ms-auto align-items-center">
        <input type="search" class="form-control" data-event-query ${open?'':'hidden'} value="${e(queries[section]||'')}" placeholder="${t('搜索')}" ${hint('搜索')}>
        <button class="btn btn-light" data-event-add="${section}" ${hint('新增')} ${disabled()}>${icon('plus-lg')}</button>
        <button class="btn btn-light" data-event-search aria-expanded="${open}" ${hint('搜索')}>${icon('search')}</button>
      </div>
    </div>
    ${draft?.relationSection===section ? editor(section) : ''}
    ${eventRows(data.weekly,date,detail)}
    ${data.pending.length?`<details class="p-3"><summary>${t('待补充信息')} (${data.pending.length})</summary>${eventRows(data.pending,date,detail)}</details>`:''}
  </section>`;
}

export function eventTables() {
  const data=displayedEvents();
  return `<div class="relations-summary-controls mb-3">
    <label class="btn btn-light" ${hint('导入员工关爱月报')}>${icon('upload')}<input class="visually-hidden" type="file" data-event-file aria-label="${t('导入员工关爱月报')}" accept=".xlsx" ${disabled()}></label>
    <span role="status">${e(feedback)}</span>
  </div>${eventSections.map(section=>table(section,data[section])).join('')}`;
}

export function bindEvents(render) {
  const root=document.querySelector('[data-basic-module="relations"]');
  if(!root)return;
  const refresh=()=>{feedback='';render();};
  const changeWeek=day=>{historyMode=false;selected=day;queries={};draft=null;refresh();};
  const find=id=>store.rows('relations').find(r=>r.id===id && eventSections.includes(r.relationSection));
  root.querySelector('[data-event-date]').onchange=({target})=>{
    if(target.value && target.validity.valid)changeWeek(target.value);
  };
  root.querySelectorAll('[data-event-panel]').forEach(panel=>{
    const section=panel.dataset.eventPanel;
    const input=panel.querySelector('[data-event-query]');
    const toggle=panel.querySelector('[data-event-search]');
    const filter=()=>{
      const query=normalize(input.value);
      panel.querySelectorAll('tbody').forEach(body=>{
        let matches=0;
        body.querySelectorAll('[data-event-row]').forEach(row=>{
          row.hidden=!normalize(row.textContent).includes(query);
          if(!row.hidden)matches++;
        });
        body.querySelector('[data-event-empty]').hidden=matches>0;
      });
    };
    input.oninput=()=>{queries[section]=input.value;filter();};
    toggle.onclick=()=>{
      input.hidden=!input.hidden;
      toggle.setAttribute('aria-expanded',String(!input.hidden));
      if(input.hidden){delete queries[section];input.value='';filter();}
      else {queries[section]=input.value;input.focus();}
    };
    if(input.value)filter();
  });
  root.querySelectorAll('[data-event-action]').forEach(button=>button.onclick=()=>{
    const key=button.dataset.eventAction;
    if(key==='cancel'){draft=null;refresh();return;}
    if(key==='history'){historyMode=!historyMode;queries={};refresh();return;}
    if(key==='latest'){changeWeek(latestDate());return;}
    changeWeek(key==='today'?'':dateOffset(key==='prev'?-7:7,week().start));
  });
  root.querySelectorAll('[data-event-add],[data-event-edit]').forEach(button=>button.onclick=()=>{
    const {eventAdd,eventEdit}=button.dataset;
    draft=eventAdd?{relationSection:eventAdd,date:historyMode?today():selected||today()}:{...find(eventEdit)};
    refresh();
    document.querySelector('[data-event-form] input')?.focus();
  });
  root.querySelectorAll('[data-event-delete]').forEach(button=>button.onclick=async()=>{
    const row=find(button.dataset.eventDelete);
    if(row && confirm(t('确认删除此记录？'))) {
      if(draft?.id===row.id)draft=null;
      try {await store.remove(row);} catch { /* ModuleStore displays the error. */ }
    }
  });
  const form=root.querySelector('[data-event-form]');
  if(form) {
    form.oninput=()=>Object.assign(draft,Object.fromEntries(new FormData(form)));
    form.onsubmit=async event=>{
      event.preventDefault();
      form.oninput();
      const epoch=store.epoch;
      try {
        const saved=await store.save(eventEntry(draft.relationSection,draft,draft.id,draft.revision));
        if(saved && epoch===store.epoch){
          draft=null;
          const {start,end}=week();
          feedback=!historyMode && saved.date && (saved.date<start || saved.date>end)
            ? t('已保存，记录日期不在所选周内。') : t('保存成功');
          render();
        }
      } catch {if(epoch===store.epoch){feedback=t('保存失败，请重试。');render();}}
    };
  }
  root.querySelector('[data-event-file]').onchange=async({target})=>{
    const file=target.files[0],epoch=store.epoch;
    if(!file)return;
    target.value='';
    try {
      const entries=await workbookEvents(await readTurnoverFile(file));
      if(epoch!==store.epoch || !root.isConnected)return;
      const ids=new Set(store.entries.map(r=>r.id));
      const fresh=entries.filter(r=>!ids.has(r.id));
      if(fresh.length && !confirm(t('确认新增 {count} 条记录？',{count:fresh.length})))return;
      if(fresh.length)await store.saveBatch(fresh);
      if(epoch!==store.epoch)return;
      feedback=t('已新增 {count} 条记录',{count:fresh.length});
    } catch {
      if(epoch!==store.epoch)return;
      feedback=t('导入未完成，请检查文件及已保存的记录。');
    }
    render();
  };
}
