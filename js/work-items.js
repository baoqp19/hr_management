import { heading, escapeHtml as e } from './utils.js';
import { t } from './i18n.js';

const owners=['阿德','庆璃','秋梅','英诗','茂但','ALL'];
const key='vnhr.work-items.v1';
let rows=[];
try { const saved=JSON.parse(globalThis.localStorage?.getItem(key)||'[]');if(Array.isArray(saved))rows=saved.filter(r=>r&&typeof r.project==='string'&&typeof r.content==='string'&&owners.includes(r.owner)&&typeof r.date==='string'&&Number.isInteger(r.progress)&&r.progress>=0&&r.progress<=100); } catch {}
function rowMarkup(row,index) {
  return `<tr><td><input class="form-control" name="project" aria-label="${t('项目')}" required maxlength="160" value="${e(row.project)}"></td>
    <td><textarea class="form-control" name="content" aria-label="${t('工作内容')}" required maxlength="2000">${e(row.content)}</textarea></td>
    <td><select class="form-select" name="owner" aria-label="${t('负责人')}" data-no-translate>${owners.map(owner=>`<option ${owner===row.owner?'selected':''}>${owner}</option>`).join('')}</select></td>
    <td><input class="form-control" name="date" type="date" aria-label="${t('完成时间')}" value="${e(row.date)}"></td>
    <td><div class="input-group mb-2"><input class="form-control" name="progress" aria-label="${t('完成进度')}" type="number" min="0" max="100" step="1" required value="${row.progress}"><span class="input-group-text">%</span></div><div class="work-items-progress"><div class="work-items-track" role="progressbar" aria-label="${t('完成进度')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${row.progress}"><span style="width:${row.progress}%"></span></div><span data-percent>${row.progress}%</span></div><button type="button" class="btn btn-light btn-sm mt-2" data-remove="${index}">${t('删除')}</button></td></tr>`;
}
export function renderWorkItems() {
  return `<section data-work-items>${heading(t('工作事项')+'：','',`<button class="btn btn-primary" type="button" data-work-add>${t('新增任务')}</button>`)}
    <p class="text-muted small">${t('工作事项仅保存在当前浏览器。')}</p><form data-work-form>
    <div class="panel"><div class="table-responsive" role="region" tabindex="0" aria-label="${t('工作事项')}">
      <table class="table work-items-table"><thead><tr>${['项目','工作内容','负责人','完成时间','完成进度'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(rowMarkup).join('')||`<tr><td colspan="5" class="text-center text-muted p-5">${t('暂无数据')}</td></tr>`}</tbody></table>
    </div></div><div class="mt-3"><button class="btn btn-primary" type="submit">${t('保存')}</button> <span role="status" data-work-message></span></div></form></section>`;
}
export function bindWorkItems() {
  const root=document.querySelector('[data-work-items]');if(!root)return;
  const read=()=>[...root.querySelectorAll('tbody tr')].filter(row=>row.querySelector('[name="project"]')).map(row=>Object.fromEntries(['project','content','owner','date','progress'].map(name=>{const value=row.querySelector(`[name="${name}"]`).value;return [name,name==='progress'?Number(value):value];})));
  const redraw=()=>{root.outerHTML=renderWorkItems();bindWorkItems();};
  root.querySelector('[data-work-add]').addEventListener('click',()=>{rows=read();rows.push({project:'',content:'',owner:owners[0],date:'',progress:0});redraw();document.querySelector('[data-work-items] tbody tr:last-child input')?.focus();});
  root.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>{rows=read();rows.splice(Number(button.dataset.remove),1);redraw();}));
  root.querySelectorAll('[name="progress"]').forEach(input=>input.addEventListener('input',()=>{
    const value=Number(input.value);if(input.value===''||!Number.isInteger(value)||value<0||value>100)return;
    const row=input.closest('tr'),bar=row.querySelector('[role="progressbar"]');bar.setAttribute('aria-valuenow',String(value));bar.firstElementChild.style.width=`${value}%`;row.querySelector('[data-percent]').textContent=`${value}%`;
  }));
  root.querySelector('form').addEventListener('input',()=>{rows=read();root.querySelector('[data-work-message]').textContent='';});
  root.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();if(!event.target.reportValidity())return;rows=read();
    try {if(!globalThis.localStorage)throw new Error('STORAGE');globalThis.localStorage.setItem(key,JSON.stringify(rows));root.querySelector('[data-work-message]').textContent=t('已保存');}
    catch {root.querySelector('[data-work-message]').textContent=t('保存失败，请重试。');}
  });
}
