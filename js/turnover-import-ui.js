import {turnoverImportStore} from './turnover-import-store.js';
import {readTurnoverFile} from './turnover-file-reader.js';
import {detectHeader,mapRoster,rosterFields,requiredRosterFields,fieldNames,organizationGroup,organizationGroups,buildTurnoverWeek,turnoverSummary,recentTurnoverPeriod,turnoverFileDate,validateTurnoverWeek} from './turnover-import-model.js';
import {turnoverRate} from './idl-turnover-data.js';
import {escapeHtml as e,dateLabel,dateOffset,number,percent} from './utils.js';
import {t,getLocale,localize} from './i18n.js';

let draft=null,details=null,importLocale,detailsLocale,onSaved;
const period=week=>`${dateLabel(week.start)} – ${dateLabel(week.end)}`;
const errorMessages={TURNOVER_DATE_BOUNDS:'缺少前后离职日期，无法估算，请补填日期。',TURNOVER_FILE:'请选择有效的 Excel 或 CSV 文件（不超过 10 MB）。',TURNOVER_READER:'文件读取组件未加载，请刷新页面。',TURNOVER_MAPPING:'请检查工作表、标题行及列对应关系。',TURNOVER_EMPLOYEE_ID:'工号缺失或无效。',TURNOVER_GROUP:'请选择所有单位对应的统计分组。',TURNOVER_NAME:'姓名缺失。',TURNOVER_DATE:'离职日期无效，请检查日期列。',TURNOVER_DUPLICATE:'同一工号存在不同记录，请核对文件。',INVALID_TURNOVER_WEEK:'请检查报告周、截止日期及人员信息。',TURNOVER_CONFLICT:'本周数据已被其他成员修改，请关闭后刷新重试。',TURNOVER_TOO_LARGE:'本周数据过多，请缩小文件范围。'};
const errorText=error=>t(errorMessages[error?.code||error?.message]||'暂时无法读取或保存离职周数据，请重试。')+(error?.row?` ${t('第 {row} 行',{row:error.row})}`:'');
function getDialog(id,title) {
  let modal=document.getElementById(id);if(modal)return modal;
  modal=document.createElement('dialog');modal.id=id;modal.className=`staffing-modal turnover-modal ${id==='turnover-import'?'turnover-import-modal':'turnover-details-modal'}`;
  modal.setAttribute('aria-labelledby',title);
  modal.addEventListener('cancel',event=>{if(id==='turnover-import'&&turnoverImportStore.status==='saving')event.preventDefault();});
  modal.addEventListener('close',()=>{if(modal.open)return;if(id==='turnover-import')draft=null;else details=null;modal.replaceChildren();document.querySelector(id==='turnover-import'?'[data-turnover-import]':modal.classList.contains('compact')?'[data-idl-leavers]':'[data-turnover-week]')?.focus();});
  document.body.append(modal);return modal;
}
export function closeTurnoverDialogs() {
  draft=null;details=null;onSaved=null;
  if(typeof document==='undefined')return;
  for(const id of ['turnover-import','turnover-details']){const modal=document.getElementById(id);if(modal?.open)modal.close();else modal?.replaceChildren();}
}
export function openTurnoverImport(saved) {
  if(turnoverImportStore.status!=='ready')return;
  draft={period:recentTurnoverPeriod(),dateEdited:false,files:{active:null,leavers:null},configs:{},jobs:{},preview:null,replace:false,error:null};onSaved=saved;renderImport(true);
}
export async function openPreparedTurnover(file,saved) {
  if(turnoverImportStore.status!=='ready')return;
  const epoch=turnoverImportStore.epoch;
  try {
    if(!file||!/\.json$/i.test(file.name)||file.size>2*1024*1024)throw new Error('INVALID_TURNOVER_WEEK');
    const record=validateTurnoverWeek(JSON.parse(await file.text()));
    if(epoch!==turnoverImportStore.epoch||turnoverImportStore.status!=='ready')return;
    openTurnoverImport(saved);
    const existing=turnoverImportStore.weeks.find(row=>row.id===record.id);
    draft.period={start:record.start,end:record.end};draft.prepared=true;
    draft.preview={...record,revision:existing?.revision||null};renderImport(true);
  }catch(error){if(epoch===turnoverImportStore.epoch&&turnoverImportStore.status==='ready'){openTurnoverImport(saved);draft.error=error;renderImport();}}
}
function tableFor(kind) {const file=draft.files[kind];return file?.sheets[draft.configs[kind]?.sheet||0];}
function configureFile(kind,sheet=0) {
  const table=draft.files[kind].sheets[sheet],detected=detectHeader(table.rows,kind);
  const groups=Object.create(null);
  if(detected.mapping.group>=0)for(const row of table.rows.slice(detected.headerRow+1)) {
    const value=String(row[detected.mapping.group]??'').trim();
    groups[value]=organizationGroup(value);
  }
  draft.configs[kind]={sheet,headerRow:detected.headerRow,mapping:detected.mapping,groups};
}
function sourceForm(kind) {
  const file=draft.files[kind],config=draft.configs[kind],table=tableFor(kind);
  const fields=rosterFields(kind);
  const required=requiredRosterFields(kind);
  const headers=table?.rows[config.headerRow]||[];
  const groupValues=table&&config.mapping.group>=0?[...new Set(table.rows.slice(config.headerRow+1).filter(row=>String(row[config.mapping.employeeId]??'').trim()).map(row=>String(row[config.mapping.group]??'').trim()).filter(Boolean))].slice(0,100):[];
  return `<fieldset class="turnover-file-panel"><legend>${t(kind==='active'?'在职人员文件':'离职人员文件')}</legend><label class="btn btn-light turnover-file-picker"><span data-source-content>${e(file?.name||t('选择文件'))}</span><input type="file" class="visually-hidden" accept=".xlsx,.xls,.csv" data-turnover-file="${kind}"></label>
  ${file?`<div class="turnover-source-options"><label>${t('工作表')}<select class="form-select" data-turnover-source="${kind}" data-source-option="sheet">${file.sheets.map((sheet,index)=>`<option value="${index}" ${index===config.sheet?'selected':''} data-source-content>${e(sheet.name)}</option>`).join('')}</select></label><label>${t('标题行')}<input class="form-control" type="number" min="1" max="${Math.max(1,table.rows.length)}" value="${config.headerRow+1}" data-turnover-source="${kind}" data-source-option="headerRow"></label></div>
  <div class="turnover-column-grid">${fields.map(field=>`<label>${t(fieldNames[field])}${required.includes(field)?' *':''}<select class="form-select" data-turnover-source="${kind}" data-field="${field}"><option value="-1">—</option>${headers.map((header,index)=>`<option value="${index}" ${index===config.mapping[field]?'selected':''} data-source-content>${index+1}. ${e(header??'')}</option>`).join('')}</select></label>`).join('')}</div>
  ${groupValues.length?`<div class="turnover-group-grid">${groupValues.map(value=>`<label><span data-source-content>${e(value)}</span><select class="form-select" data-turnover-source="${kind}" data-group-value="${e(value)}"><option value="">—</option>${organizationGroups.map(group=>`<option value="${group}" ${(config.groups[value]||organizationGroup(value))===group?'selected':''}>${t(group)}</option>`).join('')}</select></label>`).join('')}</div>`:''}`:''}</fieldset>`;
}
function previewHtml() {
  if(!draft.preview)return '';
  const summary=turnoverSummary({...draft.preview,revision:'preview',updatedAt:new Date().toISOString()});
  const estimated=draft.preview.leavers.filter(row=>row.estimatedDate).length;
  const notes=[
    draft.skippedGrade && t('两份文件中已跳过无职级记录：{count}',{count:draft.skippedGrade}),
    estimated && t('本周估算离职日期：{count}',{count:estimated}),
  ].filter(Boolean).map(note=>`<p>${note}</p>`).join('');
  return `<section class="turnover-preview"><h3>${t('预览')} · ${period(summary)}</h3><div class="table-responsive"><table class="table"><thead><tr>${['统计单位','在职','离职','离职率'].map(label=>`<th>${t(label)}</th>`).join('')}</tr></thead><tbody>${summary.records.map(row=>`<tr><th data-source-content>${e(t(row.group))}</th><td>${number(row.active)}</td><td>${number(row.resignations)}</td><td>${percent(turnoverRate(row))}</td></tr>`).join('')}</tbody></table></div>${notes}${draft.duplicates?`<p>${t('重复记录已去重：{count}',{count:draft.duplicates})}</p>`:''}${draft.preview.revision?`<label class="turnover-replace"><input type="checkbox" name="replace" ${draft.replace?'checked':''}>${t('替换本周已保存的数据')}</label>`:''}</section>`;
}
function renderImport(force=false) {
  if(!draft||typeof document==='undefined')return;
  const modal=getDialog('turnover-import','turnover-import-title');
  const busy=turnoverImportStore.status==='saving'||Object.keys(draft.jobs).length>0;
  if(force||!modal.querySelector('form')||importLocale!==getLocale()) {
    importLocale=getLocale();
    modal.innerHTML=`<form data-turnover-import-form><div class="staffing-editor-heading"><h2 id="turnover-import-title">${t('导入周数据')}</h2><button type="button" class="btn-close" data-turnover-close aria-label="${t('关闭')}"></button></div><div class="turnover-import-body">${draft.prepared ? '' : `<label class="turnover-cutoff">${t('统计截止日期')}<input class="form-control" type="date" name="cutoffDate" value="${draft.period.end}" required></label>`}<p class="turnover-import-period" data-turnover-period>${period(draft.period)}</p><p class="turnover-note">${t('每次导入保存截至所选日期的七天数据；月份视图自动汇总已保存的周。')}</p><div class="turnover-files">${draft.prepared ? `<p data-source-content>${e(draft.preview.source.active)} · ${e(draft.preview.source.leavers)}</p>` : sourceForm('active')+sourceForm('leavers')}</div><div class="auth-feedback error" data-turnover-import-error role="alert" hidden></div>${previewHtml()}</div><div class="staffing-editor-footer"><div><button type="button" class="btn btn-light" data-turnover-close>${t('取消')}</button><button type="button" class="btn btn-light" data-turnover-preview>${t('预览')}</button><button type="submit" class="btn btn-primary" data-turnover-save>${t('保存记录')}</button></div></div></form>`;
    bindImportForm(modal);
  }
  modal.querySelectorAll('input,select,button').forEach(control=>{control.disabled=busy;});
  modal.querySelector('[data-turnover-preview]').disabled=busy||!draft.files.active||!draft.files.leavers;
  modal.querySelector('[data-turnover-preview]').hidden=Boolean(draft.prepared);
  modal.querySelector('[data-turnover-save]').disabled=busy||!draft.preview||Boolean(draft.preview.revision&&!draft.replace)||turnoverImportStore.status!=='ready';
  modal.querySelector('[data-turnover-save]').textContent=t(busy?'正在处理…':'保存记录');
  const error=modal.querySelector('[data-turnover-import-error]');error.hidden=!draft.error;error.textContent=draft.error?errorText(draft.error):'';
  localize(modal);if(!modal.open){modal.showModal();(modal.querySelector('[data-turnover-file]')||modal.querySelector('[data-turnover-save]')).focus();}
}
function bindImportForm(modal) {
  modal.querySelectorAll('[data-turnover-close]').forEach(button=>button.addEventListener('click',()=>{if(turnoverImportStore.status!=='saving')modal.close();}));
  modal.querySelectorAll('[data-turnover-file]').forEach(input=>input.addEventListener('change',async()=>{
    const file=input.files?.[0];if(!file)return;
    const kind=input.dataset.turnoverFile,current=draft,epoch=turnoverImportStore.epoch,job={};
    current.jobs[kind]=job;current.error=null;current.preview=null;renderImport();
    try {const parsed=await readTurnoverFile(file);if(draft!==current||epoch!==turnoverImportStore.epoch||current.jobs[kind]!==job)return;current.files[kind]=parsed;configureFile(kind);const date=turnoverFileDate(file.name);if(date&&!current.dateEdited)current.period=recentTurnoverPeriod(date);}
    catch(error){if(draft===current&&epoch===turnoverImportStore.epoch)current.error=error;}
    finally{if(draft===current&&epoch===turnoverImportStore.epoch){delete current.jobs[kind];renderImport(true);}}
  }));
  modal.querySelector('form').addEventListener('change',event=>{
    if(!draft)return;const input=event.target;
    if(input.name==='replace'){draft.replace=input.checked;renderImport();return;}
    if(input.name==='cutoffDate') {
      try{draft.period=recentTurnoverPeriod(input.value);draft.dateEdited=true;draft.preview=null;draft.error=null;}catch(error){draft.error=error;}
      renderImport(true);return;
    }
    if(input.dataset.turnoverSource) {
      const kind=input.dataset.turnoverSource,config=draft.configs[kind];
      if(input.dataset.sourceOption==='sheet')configureFile(kind,Number(input.value));
      else if(input.dataset.sourceOption==='headerRow'){const index=Number(input.value)-1;config.headerRow=index;config.mapping=detectHeader([tableFor(kind).rows[index]||[]],kind).mapping;}
      else if(input.dataset.field)config.mapping[input.dataset.field]=Number(input.value);
      else if(input.hasAttribute('data-group-value'))config.groups[input.dataset.groupValue]=input.value;
    } else return;
    draft.preview=null;draft.replace=false;draft.error=null;renderImport(true);
  });
  modal.querySelector('[data-turnover-preview]').addEventListener('click',()=>{
    if(!modal.querySelector('form').reportValidity())return;
    try {
      const active=mapRoster(tableFor('active'),{kind:'active',...draft.configs.active}),leavers=mapRoster(tableFor('leavers'),{kind:'leavers',...draft.configs.leavers});
      const existing=turnoverImportStore.weeks.find(row=>row.start===draft.period.start);
      draft.preview=buildTurnoverWeek({date:draft.period.end,active:active.records,leavers:leavers.records,source:{active:draft.files.active.name,leavers:draft.files.leavers.name},revision:existing?.revision||null});
      draft.skippedGrade=active.skippedGrade+leavers.skippedGrade;
      draft.duplicates=active.duplicates+leavers.duplicates;draft.error=null;draft.replace=false;
    }catch(error){draft.error=error;draft.preview=null;}
    renderImport(true);
  });
  modal.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();if(!draft?.preview||turnoverImportStore.status!=='ready'||draft.preview.revision&&!draft.replace)return;
    const current=draft,epoch=turnoverImportStore.epoch;current.error=null;
    try {const saved=await turnoverImportStore.save(current.preview);if(!saved||draft!==current||epoch!==turnoverImportStore.epoch)return;const callback=onSaved;modal.close();callback?.(saved.start);}
    catch(error){if(draft===current&&epoch===turnoverImportStore.epoch){current.error=error;renderImport();}}
  });
}
export async function openTurnoverDetails(start,group='',monthlyRecord=null,{compact=false}={}) {
  const state={compact,start,end:monthlyRecord?.end||dateOffset(6,start),group,status:monthlyRecord?'ready':'loading',record:monthlyRecord,error:null};details=state;renderDetails(true);const epoch=turnoverImportStore.epoch;
  if(monthlyRecord)return;
  try {const record=await turnoverImportStore.detail(start);if(details!==state||epoch!==turnoverImportStore.epoch||!record)return;state.record=record;state.status='ready';}
  catch(error){if(details!==state||epoch!==turnoverImportStore.epoch)return;state.error=error;state.status='error';}
  renderDetails(true);
}
function renderDetails(force=false) {
  if(!details||typeof document==='undefined')return;
  const modal=getDialog('turnover-details','turnover-details-title');
  if(force||!modal.hasChildNodes()||detailsLocale!==getLocale()) {
    detailsLocale=getLocale();const rows=(details.record?.leavers||[]).filter(row=>!details.group||row.group===details.group);
    modal.classList.toggle('compact', details.compact);
    const fields=details.compact ? ['name','department','supervisor','grade'] : ['employeeId','name','group','department','supervisor','grade','reason','departureDate'];
    modal.innerHTML=`<div class="staffing-editor-heading"><h2 id="turnover-details-title">${t('离职人员明细')}${details.group?` · <span data-source-content>${e(t(details.group))}</span>`:''}</h2><button type="button" class="btn-close" data-turnover-details-close aria-label="${t('关闭')}"></button></div><div class="turnover-details-body"><p>${dateLabel(details.start)} – ${dateLabel(details.end)}</p>${details.record?.month?`<p class="turnover-note">${t('已覆盖 {covered}/{total} 天',{covered:details.record.coveredDays,total:details.record.totalDays})}</p>`:''}${details.status==='loading'?`<p role="status">${t('正在加载…')}</p>`:details.error?`<p class="auth-feedback error" role="alert">${errorText(details.error)}</p>`:`<div class="table-responsive"><table class="table turnover-details-table"><thead><tr>${fields.map(field=>`<th scope="col">${t(fieldNames[field])}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${fields.map(field=>`<td data-user-content>${field==='departureDate'?dateLabel(row[field])+(row.estimatedDate?' · '+t('估算'):''):e(row[field]||'—')}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${fields.length}" class="text-center py-4">${t('暂无数据')}</td></tr>`}</tbody></table></div>`}</div>`;
    modal.querySelector('[data-turnover-details-close]').addEventListener('click',()=>modal.close());
  }
  localize(modal);if(!modal.open){modal.showModal();modal.querySelector('button').focus();}
}
export function syncTurnoverDialogs(){renderImport();renderDetails();}
