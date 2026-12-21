import {visaStore} from './visa-store.js';
import {visaFields,visaToday,visaDaysLeft,visaStatus,filterVisas,importVisaTable} from './visa-model.js';
import {readTurnoverFile} from './turnover-file-reader.js';
import {escapeHtml as e,heading,icon,csvCell} from './utils.js';
import {t,localize,getLocale} from './i18n.js';

const statusLabels={soon:'10天内到期',expired:'已过期',valid:'有效签证',missing:'缺少到期日',all:'全部签证'};
let filters={status:'soon',search:''},page=0,draft=null,editorLocale='',message='',importEpoch=0;
let sourceVisible=false,sourcePage=0;
try {sourceVisible=globalThis.localStorage?.getItem('vnhr.ui.visaSourceVisible')==='true';} catch { /* Optional display preference. */ }
const pageSize=50;
function errorText(error) {
  const code=error.code||error.message||error;
  const messages={VISA_CONFLICT:'数据已被其他成员更新。请关闭编辑窗口，刷新后重新编辑。',VISA_UNAVAILABLE:'签证数据暂时不可用，请重试。',INVALID_VISA_DATA:'请检查输入内容和日期。',VISA_HEADERS:'未找到姓名及签证到期列，请选择正确的工作表。',VISA_EMPTY:'工作表没有可导入的人员。',TURNOVER_FILE:'无法读取文件，请选择不超过10 MB的Excel文件。',TURNOVER_READER:'Excel读取工具未加载，请刷新页面。'};
  return t(messages[code]||'操作失败，请重试。');
}
export function enterVisas() {filters={status:'soon',search:''};page=0;visaStore.load({refresh:true});}
export function resetVisas() {importEpoch++;filters={status:'soon',search:''};page=0;sourcePage=0;message='';closeVisaEditor();}
export function closeVisaEditor(currentPage) {
  if(currentPage==='visas')return;
  draft=null;
  const modal=globalThis.document?.querySelector('#visa-editor');
  if(modal?.open)modal.close();
  modal?.replaceChildren();
}
function visaActions(row,writable) {
  return `<div class="visa-row-actions"><button type="button" class="btn btn-light btn-sm" data-visa-edit="${e(row.id)}" aria-label="${t('编辑')}" title="${t('编辑')}" ${writable?'':'disabled'}>${icon('pencil')}</button><button type="button" class="btn btn-light btn-sm visa-delete-button" data-visa-remove="${e(row.id)}" aria-label="${t('删除')}" title="${t('删除')}" ${writable?'':'disabled'}>${icon('trash')}</button></div>`;
}
async function deleteVisa(id) {
  if(visaStore.status!=='ready')return;
  const record=structuredClone(visaStore.current()),row=record.rows.find(item=>item.id===id);
  if(!row||!window.confirm(`${t('确认删除此签证记录？')}\n${row.name||row.pinyin||row.employeeId||''}`))return;
  const epoch=visaStore.epoch;
  record.rows=record.rows.filter(item=>item.id!==id);message='';
  try {const saved=await visaStore.save(record);if(saved&&epoch===visaStore.epoch){message='签证记录已删除';updateView();}}
  catch {if(epoch===visaStore.epoch)updateView();}
}
function tableMarkup() {
  const rows=filterVisas(visaStore.current().rows,filters),count=rows.length;
  page=Math.max(0,Math.min(page,Math.ceil(count/pageSize)-1));
  const visible=rows.slice(page*pageSize,(page+1)*pageSize);
  const writable=visaStore.status==='ready';
  const body=visible.map(row=>{
    const status=visaStatus(row),days=visaDaysLeft(row);
    return `<tr><td data-user-content><strong>${e(row.name||row.pinyin||'—')}</strong><small class="d-block text-muted">${e(row.employeeId||'—')}</small></td><td data-user-content>${e(row.businessGroup||'—')}<small class="d-block text-muted">${e(row.department||row.division||'—')}</small></td><td data-user-content>${e(row.passport||'—')}</td><td data-user-content>${e(row.visaNumber||'—')}<small class="d-block text-muted">${e(row.visaType||'—')}</small></td><td data-source-content>${e(row.visaStart||'—')}</td><td data-source-content><strong>${e(row.visaExpiry||'—')}</strong></td><td><span class="visa-status visa-${status}">${t(statusLabels[status])}</span><small class="d-block">${days===null?'—':days<0?t('已逾期 {days} 天',{days:-days}):t('剩余 {days} 天',{days})}</small></td><td>${visaActions(row,writable)}</td></tr>`;
  }).join('');
  return `<div class="table-responsive"><table class="table visa-table"><thead><tr>${['姓名 / 工号','事业群 / 部门','护照号','签证号码 / 类别','签证开始日','签证到期','签证状态','操作'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="8" class="text-center p-5">${t(visaStore.loaded?'没有符合条件的签证记录':visaStore.status==='error'?'签证数据尚未加载，请刷新重试。':'正在加载签证数据…')}</td></tr>`}</tbody></table></div><div class="visa-pagination"><span>${visaStore.loaded?t('共 {count} 条记录',{count}):'—'} · ${t('第 {page} 页',{page:page+1})}</span><div><button class="btn btn-light btn-sm" data-visa-prev ${page===0?'disabled':''}>${t('上一页')}</button> <button class="btn btn-light btn-sm" data-visa-next ${(page+1)*pageSize>=count?'disabled':''}>${t('下一页')}</button></div></div>`;
}
function sourceTableMarkup() {
  const rows=visaStore.current().rows,count=rows.length;
  sourcePage=Math.max(0,Math.min(sourcePage,Math.ceil(count/pageSize)-1));
  const visible=rows.slice(sourcePage*pageSize,(sourcePage+1)*pageSize);
  return `<div class="table-responsive visa-source-scroll" role="region" tabindex="0" aria-label="${t('Excel数据表')}"><table class="table visa-table visa-source-table"><thead><tr>${visaFields.map(([,label])=>`<th scope="col">${t(label)}</th>`).join('')}<th scope="col">${t('操作')}</th></tr></thead><tbody>${visible.map(row=>`<tr>${visaFields.map(([key])=>`<td data-source-content class="${key==='notes'?'visa-source-notes':''}">${e(row[key]||'—')}</td>`).join('')}<td>${visaActions(row,visaStore.status==='ready')}</td></tr>`).join('')||`<tr><td colspan="${visaFields.length+1}" class="text-center p-5">${t(visaStore.loaded?'没有符合条件的签证记录':visaStore.status==='error'?'签证数据尚未加载，请刷新重试。':'正在加载签证数据…')}</td></tr>`}</tbody></table></div>
    <div class="visa-pagination"><span>${visaStore.loaded?t('共 {count} 条记录',{count}):'—'} · ${t('第 {page} 页',{page:sourcePage+1})}</span><div><button class="btn btn-light btn-sm" data-visa-source-prev ${sourcePage===0?'disabled':''}>${t('上一页')}</button> <button class="btn btn-light btn-sm" data-visa-source-next ${(sourcePage+1)*pageSize>=count?'disabled':''}>${t('下一页')}</button></div></div>`;
}
function sourcePanelMarkup() {
  return `<section class="panel mt-3 visa-source-panel" aria-labelledby="visa-source-title"><div class="visa-toolbar"><h2 id="visa-source-title">${t('Excel文件数据')}</h2><label class="form-check form-switch visa-source-switch"><input class="form-check-input" type="checkbox" role="switch" data-visa-source-toggle aria-controls="visa-source-content" ${sourceVisible?'checked':''}><span data-visa-source-label>${t(sourceVisible?'隐藏Excel数据':'显示Excel数据')}</span></label></div><div id="visa-source-content" ${sourceVisible?'':'hidden'}>${sourceVisible?sourceTableMarkup():''}</div></section>`;
}
function updateSourceTable() {
  const root=document.querySelector('#visa-source-content');if(!root)return;
  root.hidden=!sourceVisible;root.innerHTML=sourceVisible?sourceTableMarkup():'';
  bindTable(root);
  root.querySelector('[data-visa-source-prev]')?.addEventListener('click',()=>{sourcePage--;updateSourceTable();});
  root.querySelector('[data-visa-source-next]')?.addEventListener('click',()=>{sourcePage++;updateSourceTable();});
  localize(root);
}
export function renderVisas() {
  const rows=visaStore.current().rows,today=visaToday();
  const busy=visaStore.status!=='ready';
  const cards=[
    ['soon','orange','alarm-fill'], ['expired','red','calendar-x-fill'],
    ['all','blue','passport-fill'], ['missing','blue','calendar2-minus-fill'],
  ].map(([status,color,symbol])=>`<button class="visa-summary kpi-card kpi-${color} ${filters.status===status?'selected':''}" data-visa-status="${status}" aria-pressed="${filters.status===status}">
    <span class="kpi-top"><span>${t(statusLabels[status])}</span><span class="kpi-icon">${icon(symbol)}</span></span>
    <strong class="kpi-value">${!visaStore.loaded?'—':status==='all'?rows.length:rows.filter(row=>visaStatus(row,today)===status).length}</strong>
  </button>`).join('');
  return `<section data-visas>${heading(t('中干签证管理'),'',`<button class="btn btn-light" data-visa-refresh ${['loading','saving'].includes(visaStore.status)?'disabled':''}>${icon('arrow-clockwise')} ${t('刷新')}</button><button class="btn btn-light" data-visa-export ${!visaStore.loaded?'disabled':''}>${icon('download')} ${t('导出CSV')}</button><button class="btn btn-light" data-visa-import ${busy?'disabled':''}>${icon('file-earmark-excel')} ${t('导入Excel')}</button><button class="btn btn-primary" data-visa-add ${busy?'disabled':''}>${icon('plus-lg')} ${t('新增签证')}</button>`)}
    ${visaStore.mode==='demo'?`<div class="alert alert-info">${t('示例模式：签证记录仅保存在当前浏览器。真实文件数据请登录后查看。')}</div>`:''}
    ${visaStore.current().updatedAt?`<p class="text-muted small" data-visa-saved-at>${t('最近保存时间')} <time datetime="${e(visaStore.current().updatedAt)}" data-source-content>${e(new Intl.DateTimeFormat(getLocale(),{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(visaStore.current().updatedAt)))}</time></p>`:''}
    ${visaStore.error?`<div class="alert alert-danger" role="alert">${e(errorText(visaStore.error))}</div>`:''}
    ${message?`<div class="alert alert-success" role="status">${e(t(message))}</div>`:''}
    <div class="visa-summary-grid summary-cards">${cards}</div>
    <div class="panel mt-3"><div class="visa-toolbar"><div><h2>${t('签证登记表')}</h2></div><label class="visa-search"><span class="visually-hidden">${t('搜索签证记录')}</span><input class="form-control" data-visa-search type="search" value="${e(filters.search)}" placeholder="${t('搜索姓名、工号、护照或部门')}"></label><label><span class="visually-hidden">${t('签证状态')}</span><select class="form-select" data-visa-filter>${Object.entries(statusLabels).map(([key,label])=>`<option value="${key}" ${filters.status===key?'selected':''}>${t(label)}</option>`).join('')}</select></label></div>
    <div data-visa-results>${tableMarkup()}</div></div>${sourcePanelMarkup()}</section>`;
}
function bindTable(root) {
  root.querySelectorAll('[data-visa-remove]').forEach(button=>button.addEventListener('click',()=>deleteVisa(button.dataset.visaRemove)));
  root.querySelectorAll('[data-visa-edit]').forEach(button=>button.addEventListener('click',()=>openRow(button.dataset.visaEdit)));
  root.querySelector('[data-visa-prev]')?.addEventListener('click',()=>{page--;updateTable();});
  root.querySelector('[data-visa-next]')?.addEventListener('click',()=>{page++;updateTable();});
}
function updateTable() {const root=document.querySelector('[data-visa-results]');if(root){root.innerHTML=tableMarkup();bindTable(root);localize(root);}}
export function bindVisas() {
  const root=document.querySelector('[data-visas]');if(!root)return;
  root.querySelector('[data-visa-refresh]').addEventListener('click',()=>{message='';visaStore.load({refresh:true});});
  root.querySelector('[data-visa-add]').addEventListener('click',()=>openRow());
  root.querySelector('[data-visa-export]').addEventListener('click',exportVisas);
  root.querySelector('[data-visa-import]').addEventListener('click',openImport);
  root.querySelector('[data-visa-search]').addEventListener('input',event=>{filters.search=event.target.value;page=0;updateTable();});
  root.querySelector('[data-visa-filter]').addEventListener('change',event=>{filters.status=event.target.value;page=0;updateView();});
  root.querySelectorAll('[data-visa-status]').forEach(button=>button.addEventListener('click',()=>{filters.status=button.dataset.visaStatus;page=0;updateView();}));
  root.querySelector('[data-visa-source-toggle]').addEventListener('change',event=>{
    sourceVisible=event.target.checked;
    try {globalThis.localStorage?.setItem('vnhr.ui.visaSourceVisible',String(sourceVisible));} catch { /* Toggle still works in memory. */ }
    root.querySelector('[data-visa-source-label]').textContent=t(sourceVisible?'隐藏Excel数据':'显示Excel数据');
    updateSourceTable();
  });
  updateSourceTable();
  bindTable(root);syncEditor();
  if(visaStore.status==='idle')visaStore.load();
}
function updateView() {
  const root=globalThis.document?.querySelector('[data-visas]');
  if(root){root.outerHTML=renderVisas();bindVisas();localize(document.querySelector('[data-visas]'));}
  syncEditor();
}
function openRow(id) {
  if(visaStore.status!=='ready')return;
  const record=structuredClone(visaStore.current());
  let row=record.rows.find(row=>row.id===id);
  if(id&&!row)return;
  if(!row){row={id:`visa-${crypto.randomUUID()}`,...Object.fromEntries(visaFields.map(([key])=>[key,'']))};record.rows.push(row);}
  draft={kind:'row',record,rowId:row.id,error:'',isNew:!id};syncEditor();
}
function openImport() {
  if(visaStore.status!=='ready')return;
  draft={kind:'import',record:structuredClone(visaStore.current()),error:'',file:null,preview:null};syncEditor();
}
function editorMarkup() {
  if(draft.kind==='import')return `<form data-visa-form><div class="staffing-editor-heading"><h2 id="visa-editor-title">${t('导入Excel')}</h2><button type="button" class="btn-close" data-visa-cancel aria-label="${t('关闭')}"></button></div><div class="visa-editor-fields"><label>${t('选择Excel文件')}<input class="form-control" type="file" accept=".xlsx,.xls" data-visa-file></label><label>${t('工作表')}<select class="form-select" data-visa-sheet>${draft.file?.sheets.map((sheet,i)=>`<option value="${i}" ${i===draft.sheetIndex?'selected':''}>${e(sheet.name)}</option>`).join('')||''}</select></label><div class="visa-full" data-visa-preview>${importPreview()}</div><div class="alert alert-danger visa-full" data-visa-error role="alert" hidden></div></div><div class="staffing-editor-footer"><button type="button" class="btn btn-light" data-visa-cancel>${t('取消')}</button><button type="submit" class="btn btn-primary">${t('保存记录')}</button></div></form>`;
  const row=draft.record.rows.find(row=>row.id===draft.rowId);
  return `<form data-visa-form><div class="staffing-editor-heading"><h2 id="visa-editor-title">${t(draft.isNew?'新增签证':'编辑签证')}</h2><button type="button" class="btn-close" data-visa-cancel aria-label="${t('关闭')}"></button></div><div class="visa-editor-fields">${visaFields.map(([key,label,type])=>`<label class="${key==='notes'?'visa-full':''}">${t(label)}${key==='notes'?`<textarea name="${key}" class="form-control" rows="3" maxlength="3000">${e(row[key])}</textarea>`:`<input class="form-control" name="${key}" type="${type==='date'?'date':'text'}" ${type==='date'?'min="1900-01-01" max="2199-12-31"':'maxlength="300"'} value="${e(row[key])}">`}</label>`).join('')}<div class="alert alert-danger visa-full" data-visa-error role="alert" hidden></div><label class="visa-full" ${draft.isNew?'hidden':''}><span><input type="checkbox" data-visa-delete ${draft.deleting?'checked':''}> ${t('删除此签证记录')}</span></label></div><div class="staffing-editor-footer"><button type="button" class="btn btn-light" data-visa-cancel>${t('取消')}</button><button type="submit" class="btn btn-primary">${t('保存记录')}</button></div></form>`;
}
function importPreview() {
  if(!draft.preview)return `<p>${t('选择文件及工作表后预览，再保存替换登记表。')}</p>`;
  const {rows,warnings}=draft.preview;
  return `<p>${t('将导入 {count} 条记录',{count:rows.length})}</p>${warnings.length?`<div class="alert alert-warning">${t('有 {count} 处缺失姓名或无效日期；原始日期保存在备注中，请核对。',{count:warnings.length})}</div>`:''}<div class="table-responsive"><table class="table"><thead><tr><th>${t('姓名')}</th><th>${t('工号')}</th><th>${t('签证到期')}</th></tr></thead><tbody>${rows.slice(0,10).map(row=>`<tr data-source-content><td>${e(row.name||row.pinyin||'—')}</td><td>${e(row.employeeId||'—')}</td><td>${e(row.visaExpiry||'—')}</td></tr>`).join('')}</tbody></table></div><label><input type="checkbox" data-visa-replace required> ${t('确认用此文件替换当前全部签证记录')}</label>`;
}
function previewSheet() {
  try {draft.preview=importVisaTable(draft.file.sheets[draft.sheetIndex]);draft.error='';}
  catch(error){draft.preview=null;draft.error=errorText(error);}
}
function syncEditor() {
  if(!draft||!globalThis.document)return;
  let modal=document.querySelector('#visa-editor');
  if(!modal){
    modal=document.createElement('dialog');modal.id='visa-editor';modal.className='staffing-modal visa-editor';modal.setAttribute('aria-labelledby','visa-editor-title');
    modal.addEventListener('cancel',event=>{if(visaStore.status==='saving')event.preventDefault();});
    modal.addEventListener('close',()=>{draft=null;importEpoch++;modal.replaceChildren();document.querySelector('[data-visa-add]')?.focus();});
    document.body.append(modal);
  }
  if(!modal.querySelector('form')||editorLocale!==getLocale()) {
    modal.innerHTML=editorMarkup();editorLocale=getLocale();
    modal.querySelectorAll('[data-visa-cancel]').forEach(button=>button.addEventListener('click',()=>{if(visaStore.status!=='saving')closeVisaEditor();}));
    modal.querySelector('[data-visa-delete]')?.addEventListener('change',event=>{draft.deleting=event.target.checked;});
    modal.querySelector('form').addEventListener('input',event=>{
      if(draft?.kind==='row'&&visaFields.some(([key])=>key===event.target.name))draft.record.rows.find(row=>row.id===draft.rowId)[event.target.name]=event.target.value;
    });
    modal.querySelector('[data-visa-file]')?.addEventListener('change',async event=>{
      const active=draft,epoch=++importEpoch,storeEpoch=visaStore.epoch;
      try {
        const file=event.target.files[0];if(!file)return;
        active.preview=null;active.error='';active.reading=true;syncEditor();
        const parsed=await readTurnoverFile(file);
        if(draft!==active||epoch!==importEpoch||storeEpoch!==visaStore.epoch)return;
        active.file=parsed;active.sheetIndex=Math.max(0,parsed.sheets.findIndex(s=>s.name.includes('签证')));previewSheet();
      }catch(error){if(draft===active&&epoch===importEpoch){active.file=null;active.preview=null;active.error=errorText(error);}}
      finally{if(draft===active&&epoch===importEpoch){active.reading=false;modal.replaceChildren();syncEditor();}}
    });
    modal.querySelector('[data-visa-sheet]')?.addEventListener('change',event=>{draft.sheetIndex=Number(event.target.value);previewSheet();modal.querySelector('[data-visa-preview]').innerHTML=importPreview();syncEditor();});
    modal.querySelector('form').addEventListener('submit',async event=>{
      event.preventDefault();if(visaStore.status!=='ready'||draft.reading)return;
      const active=draft,epoch=visaStore.epoch;
      if(active.kind==='import'&&(!active.preview||!modal.querySelector('[data-visa-replace]')?.checked))return;
      const record=active.kind==='import'?{...active.record,rows:active.preview.rows,source:active.file.name}:active.deleting?{...active.record,rows:active.record.rows.filter(row=>row.id!==active.rowId)}:active.record;
      active.error='';
      try{const saved=await visaStore.save(record);if(saved&&draft===active&&epoch===visaStore.epoch){message=active.kind==='import'?'Excel数据已保存':'签证记录已保存';closeVisaEditor();updateView();}}
      catch(error){if(draft===active&&epoch===visaStore.epoch){active.error=errorText(error);syncEditor();}}
    });
  }
  const busy=visaStore.status==='saving'||draft.reading;
  modal.querySelectorAll('input,textarea,select,button').forEach(el=>{el.disabled=Boolean(busy);});
  const saveButton=modal.querySelector('[type="submit"]');
  saveButton.disabled=Boolean(busy||visaStore.status!=='ready'||(draft.kind==='import'&&!draft.preview));
  saveButton.textContent=t(draft.reading?'正在读取Excel…':visaStore.status==='saving'?'正在保存…':draft.kind==='import'?'保存Excel数据':'保存记录');
  modal.querySelector('form').setAttribute('aria-busy',String(Boolean(busy)));
  const error=modal.querySelector('[data-visa-error]');error.hidden=!draft.error;error.textContent=draft.error;
  localize(modal);
  if(!modal.open){modal.showModal();modal.querySelector('input')?.focus();}
}
function exportVisas() {
  const rows=visaStore.current().rows;
  const csv='\uFEFF'+[visaFields.map(([,label])=>csvCell(label)).join(','),...rows.map(row=>visaFields.map(([key])=>csvCell(row[key])).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=`中干签证管理-${visaToday()}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
visaStore.addEventListener('change',updateView);
if(typeof window!=='undefined')setInterval(()=>{if(!draft&&document.querySelector('[data-visas]')&&document.activeElement?.tagName!=='INPUT')updateView();},60000);
