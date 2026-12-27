import {moduleStore} from './module-store.js';
import {escapeHtml as e, heading, icon, dateLabel} from './utils.js';
import {t} from './i18n.js';

export function projectCards(rows = moduleStore.rows('projects')) {
  return `<div class="completed-activity-grid project-report-grid">${rows.map(row=>`<article class="completed-activity-card" data-project="${e(row.id)}"><h3 data-user-content>${e(row.title)}</h3><p>${t('进度')} <strong>${row.progress}%</strong></p><div class="staffing-meter" aria-hidden="true"><span style="width:${row.progress}%"></span></div>${row.progress < 100 ? `<p>${t('预计完成日期')} <strong>${dateLabel(row.deadline)}</strong></p>` : `<p class="tag green">${t('已完成')}</p>`}</article>`).join('')}</div>`;
}

export function renderProjects() {
  const busy = moduleStore.status !== 'ready';
  return heading(t('专案'),'') + `<section class="panel"><div class="panel-head"><h2>${t('专案管理')}</h2><button class="btn btn-light" data-project-refresh>${icon('arrow-repeat')}${t('刷新数据')}</button></div><div class="panel-body"><p data-project-message role="status">${moduleStore.error ? t('同步失败') : !moduleStore.loaded ? t('正在加载…') : ''}</p><form data-project-form class="module-editor-fields"><input name="id" type="hidden"><label>${t('专案名称')}<input class="form-control" name="title" maxlength="200" required></label><label>${t('负责人')}<input class="form-control" name="owner" maxlength="100" required></label><label>${t('进度')} (%)<input class="form-control" name="progress" type="number" min="0" max="100" step="1" value="0" required></label><label>${t('预计完成日期')}<input class="form-control" name="deadline" type="date" required></label><div><button class="btn btn-primary" type="submit" ${busy?'disabled':''}>${t('保存记录')}</button> <button class="btn btn-light" type="reset">${t('取消')}</button></div></form></div></section><section class="panel mt-4"><div class="panel-head"><h2>${t('专案列表')}</h2></div><div class="table-responsive"><table class="table"><thead><tr>${['专案名称','负责人','进度','预计完成日期','操作'].map(label=>`<th>${t(label)}</th>`).join('')}</tr></thead><tbody>${moduleStore.rows('projects').map(row=>`<tr><td data-user-content>${e(row.title)}</td><td data-user-content>${e(row.owner)}</td><td>${row.progress}%</td><td>${row.progress < 100 ? dateLabel(row.deadline) : t('已完成')}</td><td><button class="btn btn-light" data-project-edit="${e(row.id)}" ${busy?'disabled':''}>${t('编辑记录')}</button></td></tr>`).join('')}</tbody></table></div></section>`;
}

export function bindProjects(render) {
  const form = document.querySelector('[data-project-form]');
  const progress = form.elements.namedItem('progress');
  const deadline = form.elements.namedItem('deadline');
  const update = () => {deadline.required = Number(progress.value) < 100;};
  progress.addEventListener('input', update);
  form.addEventListener('reset',()=>{deadline.required=true;});
  document.querySelector('[data-project-refresh]').addEventListener('click',async()=>{await moduleStore.load({refresh:true});render();});
  document.querySelectorAll('[data-project-edit]').forEach(button=>button.addEventListener('click',()=>{
    const row = moduleStore.rows('projects').find(item=>item.id===button.dataset.projectEdit);
    for (const key of ['id','title','owner','progress','deadline']) form.elements.namedItem(key).value=row[key] ?? '';
    update(); form.elements.namedItem('title').focus();
  }));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    const previous = moduleStore.rows('projects').find(row=>row.id===fields.id);
    const submit = form.querySelector('[type="submit"]'); submit.disabled=true;
    try {
      await moduleStore.save({...fields,id:fields.id || crypto.randomUUID(),module:'projects',
        progress:Number(fields.progress),status:Number(fields.progress)===100?'已完成':'进行中',revision:previous?.revision ?? null});
      render();
    } catch {
      document.querySelector('[data-project-message]').textContent=t('专案保存失败，请刷新后重试。');
      submit.disabled=false;
    }
  });
  if (!moduleStore.loaded && ['idle','loading'].includes(moduleStore.status)) moduleStore.load().then(()=>{if(document.querySelector('[data-project-form]'))render();});
}
