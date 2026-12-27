import {relationsSummaryStore as store} from './relations-summary-store.js';
import {caseFields,caseStatuses,caseStatus,validateCase} from './relations-cases-model.js';
import {readRelationsFile} from './relations-cases-reader.js';
import {t} from './i18n.js';
import {escapeHtml as e,icon,dateLabel,number,today} from './utils.js';

let draft=null,draftRevision=null,preview=null,notice='',reading=false;
let filters={scope:'week',classification:'',status:'',query:'',page:0};
export function resetCasesView(){draft=null;draftRevision=null;preview=null;notice='';reading=false;filters={scope:'week',classification:'',status:'',query:'',page:0};}
function errorText(error) {
  const code=error?.code||error?.message||store.error;
  if(code==='RELATIONS_CONFLICT')return t('记录已被其他成员修改，请刷新后重新打开编辑。');
  if(code==='RELATIONS_FILE_ROW')return t('第 {row} 行数据无效，请检查日期、分类和反馈内容。',{row:error.row||'?'});
  if(['RELATIONS_FILE_HEADER','TURNOVER_FILE','TURNOVER_READER'].includes(code))return t('无法读取文件，请选择包含日期、分类、业务类型、问题类型和进度的 Excel。');
  if(code==='INVALID_RELATIONS_CASES')return t('请检查日期、分类和反馈内容。');
  return t('暂时无法读取或保存记录，请重试。');
}
function select(name,options,value,label) {
  return `<label>${t(label)}<select class="form-select" name="${name}">${options.map(([key,text])=>`<option value="${e(key)}" ${key===value?'selected':''}>${e(t(text))}</option>`).join('')}</select></label>`;
}
const core=['date','classification','channel','identity','name','businessType','issueType','progress','completionDate','handlerId','handlerName','feedback','result'];
function newEntries(entries) {
  if(!preview)return [];
  const ids=new Set(entries.map(row=>row.id));
  const keys=new Set(entries.map(caseKey));
  return preview.entries.filter(row=>!ids.has(row.id)&&!keys.has(caseKey(row)));
}
function caseKey(row) {
  return JSON.stringify([row.date,row.classification,row.feedback,row.name,row.employeeId,row.channel]);
}
function editor(busy) {
  if(!draft)return '';
  const field=key=>{
    const label=t(caseFields[key]),value=draft[key]??'';
    if(key==='classification')return select(key,[['咨询','咨询'],['投诉','投诉']],value,label);
    if(key==='progress')return select(key,caseStatuses.map(value=>[value,value]),caseStatus(value),label);
    if(['feedback','result'].includes(key))return `<label class="case-editor-wide">${label}<textarea class="form-control" name="${key}" rows="5" maxlength="12000" ${key==='feedback'?'required':''}>${e(value)}</textarea></label>`;
    return `<label>${label}<input class="form-control" name="${key}" type="${['date','completionDate'].includes(key)?'date':'text'}" value="${e(value)}" ${key==='date'?'required min="2000-01-01" max="2099-12-31"':key==='completionDate'?'min="2000-01-01" max="2099-12-31"':'maxlength="120"'}></label>`;
  };
  return `<section class="panel relations-case-editor" aria-labelledby="case-editor-title"><h3 id="case-editor-title">${t(store.current().entries.some(row=>row.id===draft.id)?'编辑咨询 / 投诉':'新增咨询 / 投诉')}</h3><form data-case-editor><fieldset ${busy?'disabled':''}><div class="case-editor-grid">${core.map(field).join('')}</div><details><summary>${t('其他原始字段')}</summary><div class="case-editor-grid">${Object.keys(caseFields).filter(key=>!core.includes(key)).map(field).join('')}</div></details><div class="case-editor-actions"><button type="submit" class="btn btn-primary">${t(busy?'正在保存…':'保存')}</button><button type="button" class="btn btn-light" data-case-cancel>${t('取消')}</button></div></fieldset></form></section>`;
}
export function renderCasesPanel({week}) {
  if(!store.record)return '';
  const busy=store.status!=='ready'||reading;
  const entries=store.current().entries;
  const rows=entries.filter(row=>(filters.scope==='all'||row.date>=week.start&&row.date<=week.end&&row.date<=today())&&(!filters.classification||row.classification===filters.classification)&&(!filters.status||caseStatus(row.progress)===filters.status)&&(!filters.query||Object.values(row).join(' ').toLocaleLowerCase().includes(filters.query.toLocaleLowerCase()))).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  const pages=Math.max(1,Math.ceil(rows.length/15));filters.page=Math.min(filters.page,pages-1);
  const visible=rows.slice(filters.page*15,filters.page*15+15);
  const pending=newEntries(entries);
  return `<section class="relations-cases" aria-labelledby="cases-list-title"><div class="panel-head"><div><h3 id="cases-list-title">${t('咨询与投诉明细')}</h3><p>${t('共 {count} 条记录',{count:number(entries.length)})}${store.record.source?` · <span data-source-content>${e(store.record.source)}</span>`:''}</p></div><div class="case-editor-actions"><label class="btn btn-light ${busy?'disabled':''}">${icon('file-earmark-excel')}${t(reading?'正在加载…':'导入 Excel')}<input class="visually-hidden" type="file" accept=".xlsx,.xls,.csv" data-case-import ${busy?'disabled':''}></label><button class="btn btn-primary" data-case-new ${busy?'disabled':''}>${icon('plus-lg')}${t('新增咨询 / 投诉')}</button></div></div>
    ${notice?`<p class="info-note" role="status">${e(notice)}</p>`:''}
    ${store.error?`<p class="auth-feedback error" role="alert">${e(errorText())}</p>`:''}
    ${preview?`<div class="panel case-import-preview"><p>${t('文件共 {total} 条，将新增 {count} 条；已存在的记录保留当前修改。',{total:number(preview.entries.length),count:number(pending.length)})}</p><button class="btn btn-primary" data-case-import-save ${busy||!pending.length?'disabled':''}>${t('确认导入')}</button><button class="btn btn-light" data-case-import-cancel ${busy?'disabled':''}>${t('取消')}</button></div>`:''}
    ${editor(busy)}
    <form class="case-list-filters" data-case-filters>${select('scope',[['week','报告周'],['all','全部记录']],filters.scope,'日期范围')}${select('classification',[['','全部分类'],['咨询','咨询'],['投诉','投诉']],filters.classification,'分类')}${select('status',[['','全部状态'],...caseStatuses.map(value=>[value,value])],filters.status,'处理状态')}<label>${t('搜索')}<input class="form-control" type="search" name="query" value="${e(filters.query)}" maxlength="200"></label><button class="btn btn-light" type="submit">${t('筛选')}</button></form>
    <div class="table-responsive panel"><table class="table relations-cases-table"><caption class="visually-hidden">${t('咨询与投诉明细')}</caption><thead><tr>${['日期','分类','业务类型','问题类型','反馈内容','处理状态','处理人姓名','操作'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${visible.length?visible.map(row=>`<tr><td class="date-cell">${dateLabel(row.date)}</td><td>${t(row.classification)}</td><td data-source-content>${e(row.businessType||'—')}</td><td data-source-content>${e(row.issueType||'—')}</td><td class="case-feedback-cell"><details><summary data-source-content>${e(row.feedback)}</summary><p class="case-feedback-full" data-source-content>${e(row.feedback)}</p><strong>${t('问题处理结果')}</strong><p data-source-content>${e(row.result||'—')}</p></details></td><td><span class="tag ${caseStatus(row.progress)==='已完成'?'green':'orange'}">${t(caseStatus(row.progress))}</span>${row.completionDate?`<small>${dateLabel(row.completionDate)}</small>`:''}</td><td data-source-content>${e(row.handlerName||'—')}</td><td><button class="btn btn-light" data-case-edit="${e(row.id)}" ${busy?'disabled':''}>${t('编辑')}</button></td></tr>`).join(''):`<tr><td colspan="8" class="text-center py-5">${t('暂无数据')}</td></tr>`}</tbody></table></div>
    <div class="case-list-pagination"><span>${t('共 {count} 条记录',{count:number(rows.length)})} · ${filters.page+1} / ${pages}</span><button class="btn btn-light" data-case-prev ${!filters.page?'disabled':''}>${t('上一页')}</button><button class="btn btn-light" data-case-next ${filters.page>=pages-1?'disabled':''}>${t('下一页')}</button></div></section>`;
}
export function bindCasesPanel(render,onSaved) {
  const focusEditor=()=>{render();document.querySelector('[data-case-editor] input')?.focus();};
  document.querySelector('[data-case-new]')?.addEventListener('click',()=>{draftRevision=store.current().revision;draft={id:crypto.randomUUID(),date:today(),classification:'咨询',progress:'待处理',feedback:''};notice='';focusEditor();});
  for(const button of document.querySelectorAll('[data-case-edit]'))button.addEventListener('click',()=>{draftRevision=store.current().revision;draft={...store.current().entries.find(row=>row.id===button.dataset.caseEdit)};notice='';focusEditor();});
  document.querySelector('[data-case-cancel]')?.addEventListener('click',()=>{draft=null;render();});
  document.querySelector('[data-case-editor]')?.addEventListener('input',event=>{if(draft && Object.hasOwn(caseFields,event.target.name))draft[event.target.name]=event.target.value;});
  document.querySelector('[data-case-editor]')?.addEventListener('submit',async event=>{
    event.preventDefault();if(store.status!=='ready')return;
    const input=Object.fromEntries(new FormData(event.currentTarget));
    try {
      draft=validateCase({...draft,...input});
      if(store.current().entries.some(row=>row.id!==draft.id&&caseKey(row)===caseKey(draft))){notice=t('已有相同记录，请编辑原记录。');render();return;}
      await store.save({...store.current(),revision:draftRevision,entries:[...store.current().entries.filter(row=>row.id!==draft.id),draft]});
      if(!draft)return;
      onSaved?.(draft.date);
      filters={scope:today()<draft.date?'all':'week',classification:'',status:'',query:'',page:0};
      draft=null;notice=t('保存成功');
    } catch(error){notice=errorText(error);}
    render();
  });
  const filterForm=document.querySelector('[data-case-filters]');
  const filter=event=>{event.preventDefault();filters={...filters,...Object.fromEntries(new FormData(filterForm)),page:0};render();};
  filterForm?.addEventListener('submit',filter);
  filterForm?.querySelectorAll('select').forEach(select=>select.addEventListener('change',filter));
  document.querySelector('[data-case-prev]')?.addEventListener('click',()=>{filters.page--;render();});
  document.querySelector('[data-case-next]')?.addEventListener('click',()=>{filters.page++;render();});
  document.querySelector('[data-case-import]')?.addEventListener('change',async event=>{
    const file=event.target.files?.[0];if(!file)return;
    const epoch=store.epoch;reading=true;notice='';render();
    try{const value=await readRelationsFile(file);if(epoch===store.epoch)preview=value;}
    catch(error){if(epoch===store.epoch)notice=errorText(error);}
    finally{if(epoch===store.epoch){reading=false;render();}}
  });
  document.querySelector('[data-case-import-cancel]')?.addEventListener('click',()=>{preview=null;render();});
  document.querySelector('[data-case-import-save]')?.addEventListener('click',async()=>{
    if(!preview||store.status!=='ready')return;
    try {
      const current=store.current();
      await store.save({...current,source:preview.source,entries:[...current.entries,...newEntries(current.entries)]});
      preview=null;notice=t('保存成功');
    }catch(error){notice=errorText(error);}
    render();
  });
}
