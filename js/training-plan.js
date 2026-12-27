import { bindActivityPlan, clearActivityPlan, renderActivityPlan } from './relations-plan.js';
import { trainingPlanStore as store } from './training-plan-store.js';
import { validateTrainingPlan } from './training-plan-model.js';
import { icon, number, timeLabel, escapeHtml as e } from './utils.js';
import { colors } from './charts.js';
import { t, getLocale, localize } from './i18n.js';

let draft=null, editorLocale='', editorError='', message='';
const monthLabel=month=>t('{month}月',{month});
const period=row=>row.startMonth===row.endMonth ? monthLabel(row.startMonth) : t('{start}—{end}月',{start:row.startMonth,end:row.endMonth});
const palette=[colors.primary,colors.green,colors.blue];
function organizerColor(organizer) {
  if(organizer==='立铠')return colors.green;
  if(organizer==='园区')return colors.blue;
  return palette[[...organizer].reduce((sum,char)=>sum+char.codePointAt(0),0)%palette.length];
}
function errorText(code=store.error) {
  return t(code==='TRAINING_PLAN_CONFLICT' ? '培训规划已被其他成员修改，请刷新后重新编辑。' : code==='INVALID_TRAINING_PLAN' ? '请填写培训项目、举办方，并检查月份范围。' : '培训规划读取或保存失败，请重试。');
}

export function renderTrainingPlan() {
  const record=store.current(),busy=['loading','saving'].includes(store.status),writable=store.status==='ready';
  const organizers=[...new Set(record.rows.map(row=>row.organizer))];
  const editButton=row=>`<button type="button" class="btn btn-light btn-sm training-gantt-edit" data-training-edit="${e(row.id)}" title="${e(t('编辑 {title}',{title:row.title}))}" aria-label="${e(t('编辑 {title}',{title:row.title}))}" ${writable?'':'disabled'}>${icon('pencil')}</button>`;
  const rows=record.rows.map(row=>{
    let months='';
    for(let month=1;month<=12;month++) {
      if(month===row.startMonth) {
        months+=`<td colspan="${row.endMonth-row.startMonth+1}" class="training-gantt-span"><button type="button" class="training-gantt-bar" style="--gantt-color:${organizerColor(row.organizer)}" data-training-edit="${e(row.id)}" aria-label="${e(t('编辑 {title}',{title:row.title}))}" title="${e(`${row.title} · ${period(row)}${row.notes?' · '+row.notes:''}`)}" ${writable?'':'disabled'}><span data-source-content>${e(row.title)}</span></button></td>`;
        month=row.endMonth;
      } else months+='<td class="training-gantt-empty" aria-hidden="true"></td>';
    }
    return `<tr>${months}<td>${editButton(row)}</td></tr>`;
  }).join('');
  const saved=store.loaded && Boolean(record.revision);
  const actions = `<div class="training-plan-actions"><button class="btn btn-light" data-training-refresh ${busy?'disabled':''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-light" data-training-save ${!writable||saved?'disabled':''}>${icon('check2-circle')}${t(saved?'已保存':'保存规划')}</button><button class="btn btn-primary" data-training-new ${!writable||record.rows.length>=100?'disabled':''}>${icon('plus-lg')}${t('新增规划项目')}</button></div>`;
  const notices = `${store.error?`<p class="auth-feedback error" role="alert">${errorText()}</p>`:''}${message?`<p class="auth-feedback success" role="status">${t(message)}</p>`:''}`;
  return `<section class="training-year-plan" data-training-plan aria-labelledby="training-plan-title">
    ${renderActivityPlan({scope:'training',actions,notices})}
    <details class="panel training-schedule">
      <summary>${icon('calendar-range')}${t('甘特图 · 点击色条可编辑培训安排')}</summary>
    <div class="training-plan-summary"><span>${t('{count} 个培训项目',{count:number(record.rows.length)})}</span><div class="training-plan-legend">${organizers.map(organizer=>`<span data-source-content><b style="background:${organizerColor(organizer)}"></b>${e(organizer)}</span>`).join('')}</div><span role="status">${t(!store.loaded ? busy?'正在加载已保存的数据…':'尚未加载已保存的数据；当前显示图片初始规划。' : saved ? store.mode==='demo'?'规划已保存在此浏览器。':'规划已共享保存，重新打开仍可查看。' : '图片初始规划尚未保存，请点击保存规划。')}${saved?` · ${timeLabel(record.updatedAt)}`:''}</span></div>
    <div class="table-responsive training-gantt-scroll"><table class="table training-gantt"><caption class="visually-hidden">${t('2027年培训规划')} · ${t('甘特图')}</caption><colgroup>${'<col class="training-gantt-month-col">'.repeat(12)}<col class="training-gantt-action-col"></colgroup><thead><tr>${[1,2,3,4].map(quarter=>`<th colspan="3" scope="colgroup">${t('第 {quarter} 季度',{quarter})}</th>`).join('')}<th rowspan="2" scope="col" title="${t('操作')}" aria-label="${t('操作')}">${icon('pencil')}</th></tr><tr>${Array.from({length:12},(_,i)=>`<th scope="col">${monthLabel(i+1)}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="13" class="text-center py-4">${t('暂无培训规划，请新增项目。')}</td></tr>`}</tbody></table></div>
    </details>
  </section>`;
}

function updateSection() {
  if(typeof document==='undefined')return;
  const section=document.querySelector('[data-training-plan]');
  if(section) {
    const expanded=section.querySelector('.training-schedule')?.open;
    section.outerHTML=renderTrainingPlan();
    if(expanded)document.querySelector('.training-schedule').open=true;
    bindTrainingPlan(document);
  }
  syncEditor();
}
export function configureTrainingPlan(config) {closeTrainingPlanEditor();clearActivityPlan('training');message='';store.configure(config);}
export function clearTrainingPlan() {closeTrainingPlanEditor();clearActivityPlan('training');message='';store.clear();}
export function closeTrainingPlanEditor(page) {
  if(page==='training')return;
  draft=null;editorError='';editorLocale='';
  if(typeof document==='undefined')return;
  const dialog=document.querySelector('#training-plan-editor');
  if(dialog?.open)dialog.close();
  dialog?.replaceChildren();
}
const monthOptions=value=>Array.from({length:12},(_,index)=>`<option value="${index+1}" ${value===index+1?'selected':''}>${monthLabel(index+1)}</option>`).join('');
function editorMarkup() {
  const row=draft.row,remove=draft.action==='delete';
  return `<form data-training-form><div class="staffing-editor-heading"><h2 id="training-plan-editor-title">${t(remove?'删除规划项目':draft.action==='add'?'新增规划项目':'编辑培训规划')}</h2><button type="button" class="btn-close" data-training-cancel aria-label="${t('关闭')}"></button></div>
    <div class="training-plan-fields">${remove?`<p>${t('确定删除此培训项目？')}</p><strong data-source-content>${e(row.title)}</strong>`:`<label class="training-plan-full">${t('培训项目')}<input class="form-control" name="title" required maxlength="200" value="${e(row.title)}"></label><label class="training-plan-full">${t('举办方')}<input class="form-control" name="organizer" required maxlength="100" value="${e(row.organizer)}"></label><label>${t('开始月份')}<select class="form-select" name="startMonth">${monthOptions(row.startMonth)}</select></label><label>${t('结束月份')}<select class="form-select" name="endMonth">${monthOptions(row.endMonth)}</select></label><label class="training-plan-full">${t('备注')}<textarea class="form-control" name="notes" maxlength="2000" rows="3">${e(row.notes)}</textarea></label>`}
    <p class="auth-feedback error training-plan-full" data-training-error role="alert" hidden></p></div>
    <div class="staffing-editor-footer">${draft.action==='edit'?`<button type="button" class="btn btn-outline-danger" data-training-delete>${t('删除')}</button>`:''}<button type="button" class="btn btn-light" data-training-cancel>${t('取消')}</button><button type="submit" class="btn ${remove?'btn-danger':'btn-primary'}" data-training-submit>${t(remove?'确认删除':'保存规划')}</button></div></form>`;
}
async function saveDraft(event) {
  event.preventDefault();
  if(!draft || store.status!=='ready')return;
  const submitted=draft,epoch=store.epoch,record=structuredClone(store.current());
  record.revision=submitted.revision;
  try {
    if(submitted.action!=='delete') {
      for(const field of ['title','organizer','notes','startMonth','endMonth']) {
        const value=event.currentTarget.querySelector(`[name="${field}"]`).value;
        submitted.row[field]=field.endsWith('Month')?Number(value):value;
      }
    }
    record.rows=record.rows.filter(row=>row.id!==submitted.row.id);
    if(submitted.action!=='delete') {
      const oldIndex=store.current().rows.findIndex(row=>row.id===submitted.row.id);
      record.rows.splice(oldIndex<0?record.rows.length:oldIndex,0,submitted.row);
    }
    validateTrainingPlan(record);
    const saved=await store.save(record);
    if(!saved || draft!==submitted || epoch!==store.epoch)return;
    message=submitted.action==='delete'?'培训项目已删除':'培训规划已保存';closeTrainingPlanEditor();updateSection();
    document.querySelector(`[data-training-edit="${submitted.row.id}"]`)?.focus();
  } catch(error) {
    if(draft===submitted && epoch===store.epoch){editorError=error.code||error.message;syncEditor();}
  }
}
function syncEditor() {
  if(!draft || typeof document==='undefined')return;
  let dialog=document.querySelector('#training-plan-editor');
  if(!dialog) {
    dialog=document.createElement('dialog');dialog.id='training-plan-editor';dialog.className='staffing-modal training-plan-editor';
    dialog.setAttribute('aria-labelledby','training-plan-editor-title');
    dialog.addEventListener('cancel',event=>{if(store.status==='saving')event.preventDefault();});
    dialog.addEventListener('close',()=>{if(!dialog.open){draft=null;editorError='';dialog.replaceChildren();}});
    document.body.append(dialog);
  }
  if(!dialog.querySelector('form') || editorLocale!==getLocale() || dialog.dataset.action!==draft.action) {
    dialog.innerHTML=editorMarkup();editorLocale=getLocale();dialog.dataset.action=draft.action;
    dialog.querySelectorAll('[data-training-cancel]').forEach(button=>button.addEventListener('click',()=>{if(store.status!=='saving')closeTrainingPlanEditor();}));
    dialog.querySelectorAll('input,select,textarea').forEach(input=>input.addEventListener('input',()=>{if(draft)draft.row[input.name]=input.name.endsWith('Month')?Number(input.value):input.value;}));
    dialog.querySelector('[data-training-delete]')?.addEventListener('click',()=>{draft.action='delete';editorError='';syncEditor();});
    dialog.querySelector('form').addEventListener('submit',saveDraft);
  }
  dialog.querySelectorAll('input,select,textarea,button').forEach(control=>{control.disabled=store.status==='saving';});
  dialog.querySelector('[data-training-submit]').disabled=store.status!=='ready';
  const error=dialog.querySelector('[data-training-error]');error.hidden=!editorError;error.textContent=editorError?errorText(editorError):'';
  localize(dialog);
  if(!dialog.open){dialog.showModal();dialog.querySelector(draft.action==='delete'?'[data-training-cancel]':'[name="title"]')?.focus();}
}
export function bindTrainingPlan(root=document) {
  const section=root.querySelector('[data-training-plan]');if(!section)return;
  const rows=store.current().rows.map(row=>({id:row.id,name:row.title,period:period(row),month:row.startMonth}))
    .sort((a,b)=>a.month-b.month);
  bindActivityPlan(section,store.mode,{scope:'training',rows,storage:store.storage,writable:store.status==='ready'});
  section.querySelector('[data-training-refresh]').addEventListener('click',()=>{message='';store.load({refresh:true});});
  section.querySelector('[data-training-save]').addEventListener('click',async()=>{
    if(store.status!=='ready')return;
    const epoch=store.epoch;
    try {const saved=await store.save(structuredClone(store.current()));if(saved && epoch===store.epoch){message='培训规划已保存';updateSection();}}
    catch { /* Store error is shown alongside the plan. */ }
  });
  section.querySelector('[data-training-new]').addEventListener('click',()=>{
    if(store.status!=='ready'||store.current().rows.length>=100)return;
    draft={action:'add',revision:store.current().revision,row:{id:crypto.randomUUID(),title:'',organizer:'',startMonth:1,endMonth:1,notes:''}};editorError='';message='';syncEditor();
  });
  section.addEventListener('click',event=>{
    const button=event.target.closest('[data-training-edit]');
    if(!button)return;
    if(store.status!=='ready')return;
    const row=store.current().rows.find(row=>row.id===button.dataset.trainingEdit);if(!row)return;
    draft={action:'edit',revision:store.current().revision,row:structuredClone(row)};editorError='';message='';syncEditor();
  });
  syncEditor();
  if(store.status==='idle')store.load();
}
store.addEventListener('change',updateSection);
