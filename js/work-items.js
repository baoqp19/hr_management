import { heading, icon, escapeHtml as e } from './utils.js';
import { t } from './i18n.js';
import { downloadWorkItemsImage } from './work-items-image.js';
import { workItemOwnerStyle, workItemOwnerPhotos, normalizeWorkItemOwner, ownerNames, validWorkOwners, assignedTo } from './work-items-owners.js';
import { workItemDeadline } from './work-items-deadline.js';
import { readWorkBoard, saveWorkBoard } from './api.js';

const members=new Set(['阿德','庆璃','秋梅','茂丹','英诗']);
const owners=[...members,'ALL'];
const key='vnhr.work-items.v1';
let rows=[];
try { const saved=JSON.parse(globalThis.localStorage?.getItem(key)||'[]');if(Array.isArray(saved))rows=saved.map(r=>r&&({...r,owner:normalizeWorkItemOwner(r.owner)})).filter(r=>r&&typeof r.project==='string'&&typeof r.content==='string'&&validWorkOwners(r.owner,members)&&typeof r.date==='string'&&Number.isInteger(r.progress)&&r.progress>=0&&r.progress<=100); } catch {}
function ownerSummary(value) {
  return ownerNames(value).map(name=> {
    const photo=workItemOwnerPhotos[name];
    const image=photo ? `<img src="${photo.src}" alt="" style="object-position:${photo.position}">` : '';
    return `<span class="work-owner-chip" style="${workItemOwnerStyle(name)}">
      ${photo?`<span class="work-items-avatar" aria-hidden="true">${e(name.slice(-1))}${image}</span>`:''}${e(name)}</span>`;
  }).join('');
}
function rowMarkup(row,index) {
  const selected=ownerNames(row.owner);
  return `<tr><td><input class="form-control" name="project" aria-label="${t('项目')}" required maxlength="160" value="${e(row.project)}"></td>
    <td><textarea class="form-control" name="content" aria-label="${t('工作内容')}" required maxlength="2000">${e(row.content)}</textarea></td>
    <td><details class="work-items-owner" data-no-translate>
      <summary aria-label="${t('负责人')} ${e(row.owner)}">${ownerSummary(row.owner)}</summary>
      <input type="hidden" name="owner" value="${e(row.owner)}">
      ${owners.map(name=>`<label><input type="checkbox" value="${name}" ${selected.includes(name)?'checked':''}> ${name}</label>`).join('')}
    </details></td>
    <td><input class="form-control" name="date" type="date" aria-label="${t('完成时间')}" value="${e(row.date)}"></td>
    <td><div class="work-items-progress"><div class="work-items-track" role="progressbar" aria-label="${t('完成进度')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${row.progress}"><span style="width:${row.progress}%"></span></div><label class="work-items-number"><input name="progress" aria-label="${t('完成进度')}" type="number" min="0" max="100" step="1" required value="${row.progress}"><span>%</span></label></div></td><td class="work-items-actions"><button type="button" class="work-items-icon" data-work-edit aria-label="${t('编辑')}" title="${t('编辑')}">${icon('pencil-square')}</button><button type="button" class="work-items-delete" data-remove="${index}" aria-label="${t('删除')}" title="${t('删除')}">${icon('trash')}</button></td></tr>`;
}
const originalRows=rows;
let shared=false, revision, dirty=false, session=0, saving=false;
export function resetWorkItems() {
  session++;
  rows=originalRows;
  revision=undefined;
  dirty=saving=false;
}
export function renderWorkItems(live=shared,enter=false) {
  shared=live;
  if(shared && enter && !dirty && !saving) revision=undefined;
  if(shared && revision===undefined) return `<section data-work-items data-loading role="status">${t('正在加载…')}</section>`;
  return `<section data-work-items>${heading(t('工作事项'),t('对工作事项进行跟踪与管理，明确责任人、完成时间及进度。'),`<button class="work-items-icon" type="button" data-work-filter-toggle aria-expanded="false" aria-controls="work-items-filter" aria-label="${t('筛选')}" title="${t('筛选')}">${icon('funnel')}</button><button class="work-items-icon" type="button" data-work-add aria-label="${t('新增任务')}" title="${t('新增任务')}">${icon('plus-lg')}</button><button class="work-items-icon work-items-save" type="submit" form="work-items-form" aria-label="${t('保存')}" title="${t('保存')}">${icon('pencil')}</button>`)}
    <div id="work-items-filter" class="work-items-filter" hidden><label>${t('负责人')} <select class="form-select" data-work-filter data-no-translate><option value="">${t('全部')}</option>${owners.map(owner=>`<option value="${owner}">${owner}</option>`).join('')}</select></label></div><form id="work-items-form" data-work-form>
    <div class="work-items-panel"><div class="table-responsive" role="region" tabindex="0" aria-label="${t('工作事项')}">
      <table class="table work-items-table"><thead><tr>${[['项目','clipboard'],['工作内容','layers'],['负责人','person'],['完成时间','calendar4'],['完成进度','bar-chart']].map(([label,symbol])=>`<th scope="col">${icon(symbol)}<span>${t(label)}</span></th>`).join('')}<th scope="col" aria-label="${t('编辑')}">${icon('pencil-square')}</th></tr></thead>
      <tbody>${rows.map(rowMarkup).join('')||`<tr><td colspan="6" class="text-center p-5">${t('暂无数据')}</td></tr>`}</tbody></table>
    </div></div><div class="work-items-footer"><small>${t(!shared?'工作事项仅保存在当前浏览器。':revision===null?'保存后将与团队共享此列表。':'团队共享列表，请保存进度以更新提醒。')}</small><span role="status" data-work-message></span></div></form></section>`;
}
export function bindWorkItems() {
  const root=document.querySelector('[data-work-items]');if(!root)return;
  const read=()=>[...root.querySelectorAll('tbody tr')].filter(row=>row.querySelector('[name="project"]')).map(row=>Object.fromEntries(['project','content','owner','date','progress'].map(name=>{const value=row.querySelector(`[name="${name}"]`).value;return [name,name==='progress'?Number(value):value];})));
  const redraw=()=>{root.outerHTML=renderWorkItems();bindWorkItems();};
  const epoch=session;
  if(root.hasAttribute('data-loading')){
    readWorkBoard().then(board=>{
      if(epoch!==session || !root.isConnected)return;
      if(!Array.isArray(board.rows) || !(board.revision===null || typeof board.revision==='string'))throw new Error();
      revision=board.revision;
      rows=revision===null ? originalRows.slice() : board.rows;
      redraw();
    }).catch(()=>{
      if(epoch!==session || !root.isConnected)return;
      root.innerHTML=`<button class="btn btn-light" type="button">${t('刷新数据')}</button>`;
      root.querySelector('button').onclick=redraw;
    });
    return;
  }
  root.querySelector('form').addEventListener('input',()=>{dirty=true;});
  root.querySelectorAll('[data-work-add],[data-remove]').forEach(button=>button.addEventListener('click',()=>{dirty=true;}));
  const updateDeadlines=()=>root.querySelectorAll('tbody tr').forEach(row=>{
    row.querySelector('[data-work-warning]')?.remove();
    const state=workItemDeadline(row.querySelector('[name="date"]')?.value||'',row.querySelector('[name="progress"]')?.value);
    row.classList.toggle('work-items-urgent',Boolean(state));
    if(!state)return;
    const label=t(state==='overdue'?'已逾期':'两天内到期');
    const warning=document.createElement('span');warning.dataset.workWarning='';warning.className='work-items-warning';
    warning.setAttribute('role','img');warning.setAttribute('aria-label',label);warning.title=label;
    warning.innerHTML=`${icon('exclamation-circle-fill')} <span>${e(label)}</span>`;
    row.querySelector('[name="date"]').insertAdjacentElement('afterend',warning);
  });
  updateDeadlines();
  root.querySelector('form').addEventListener('input',updateDeadlines);
  root.querySelector('form').addEventListener('change',updateDeadlines);
  root.querySelectorAll('.work-items-owner').forEach(picker=>{
    const field=picker.querySelector('[name="owner"]');
    const summary=picker.querySelector('summary');
    const boxes=[...picker.querySelectorAll('input[type="checkbox"]')];
    const watchPhotos=()=>summary.querySelectorAll('img').forEach(img=>{
      img.onerror=()=>img.remove();
      if(img.complete&&!img.naturalWidth)img.remove();
    });
    watchPhotos();
    picker.addEventListener('input',({target})=>{
      if(target.checked){
        for(const box of boxes){
          if(box!==target && (target.value==='ALL'||box.value==='ALL'))box.checked=false;
        }
      }
      if(!boxes.some(box=>box.checked))target.checked=true;
      field.value=boxes.filter(box=>box.checked).map(box=>box.value).join('、');
      summary.innerHTML=ownerSummary(field.value);
      summary.setAttribute('aria-label',t('负责人')+' '+field.value);
      watchPhotos();
    });
  });
  root.querySelector('[data-work-export]')?.remove();
  const exportButton=document.createElement('button');
  exportButton.type='button';exportButton.className='work-items-icon';exportButton.dataset.workExport='';
  exportButton.setAttribute('aria-label',t('下载会议记录图片'));exportButton.title=t('下载会议记录图片');exportButton.innerHTML=icon('download');
  root.querySelector('.heading-actions').prepend(exportButton);
  exportButton.addEventListener('click',async()=>{
    if(exportButton.disabled)return;exportButton.disabled=true;exportButton.setAttribute('aria-busy','true');
    const message=root.querySelector('[data-work-message]');message.textContent=t('正在生成图片…');
    try {await downloadWorkItemsImage(root);message.textContent=t('图片已下载');}
    catch {message.textContent=t('图片下载失败，请重试。');}
    finally {exportButton.disabled=false;exportButton.removeAttribute('aria-busy');}
  });
  root.querySelector('[data-work-filter-toggle]').addEventListener('click',event=>{const panel=root.querySelector('#work-items-filter');panel.hidden=!panel.hidden;event.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));});
  root.querySelector('[data-work-filter]').addEventListener('change',event=>{
    const filter=event.target.value;
    root.querySelectorAll('tbody tr').forEach(row=>{
      const value=row.querySelector('[name="owner"]')?.value;
      row.hidden=Boolean(filter&&!assignedTo(value,filter));
    });
  });
  root.querySelectorAll('[data-work-edit]').forEach(button=>button.addEventListener('click',()=>{const input=button.closest('tr').querySelector('[name="progress"]');input.focus();input.select();}));
  root.querySelector('[data-work-add]').addEventListener('click',()=>{rows=read();rows.push({project:'',content:'',owner:owners[0],date:'',progress:0});redraw();document.querySelector('[data-work-items] tbody tr:last-child input')?.focus();});
  root.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>{rows=read();rows.splice(Number(button.dataset.remove),1);redraw();}));
  root.querySelectorAll('[name="progress"]').forEach(input=>input.addEventListener('input',()=>{
    const value=Number(input.value);if(input.value===''||!Number.isInteger(value)||value<0||value>100)return;
    const row=input.closest('tr'),bar=row.querySelector('[role="progressbar"]');bar.setAttribute('aria-valuenow',String(value));bar.firstElementChild.style.width=`${value}%`;
  }));
  root.querySelector('form').addEventListener('input',()=>{rows=read();root.querySelector('[data-work-message]').textContent='';});
  root.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();if(!event.target.reportValidity())return;rows=read();
    if(shared){
      if(saving)return;
      saving=dirty=true;
      const snapshot=rows;
      const message=root.querySelector('[data-work-message]');
      message.textContent=t('正在保存…');
      try{
        const result=await saveWorkBoard(snapshot,revision);
        if(epoch!==session)return;
        if(typeof result.revision!=='string')throw new Error();
        revision=result.revision;
        dirty=rows!==snapshot;
        root.querySelector('.work-items-footer small').textContent=t('团队共享列表，请保存进度以更新提醒。');
        if(!dirty)message.textContent=t('已保存');
      }catch(error){
        message.textContent=t(error.code==='WORK_CONFLICT'?'列表已更改，请复制未保存的内容后重新加载页面。':'保存失败，请重试。');
      }finally{if(epoch===session)saving=false;}
      return;
    }
    try {if(!globalThis.localStorage)throw new Error('STORAGE');globalThis.localStorage.setItem(key,JSON.stringify(rows));root.querySelector('[data-work-message]').textContent=t('已保存');}
    catch {root.querySelector('[data-work-message]').textContent=t('保存失败，请重试。');}
  });
}
