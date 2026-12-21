import {renderActivityPlan, bindActivityPlan, clearActivityPlan} from './relations-plan.js';
import {eventStats,eventTables,resetEvents} from './relations-events.js';
import { heading, icon, kpi, number, escapeHtml as e, dateLabel, today } from './utils.js';
import { moduleStore } from './module-store.js';
import { moduleStatuses, relationSection, relationCaseTypes } from './module-model.js';
import { prepareModulePhoto, maxModulePhotos } from './module-photos.js';
import { t, getLocale, localize } from './i18n.js';
import {relationsSummaryStore} from './relations-summary-store.js';
import {renderRelationsSummary,currentRelationsSummary} from './relations-summary.js';
import { renderSeedInstructors, bindSeedInstructors, configureSeedInstructors, clearSeedInstructors, closeSeedInstructorEditor } from './seed-instructors.js';
import { renderTrainingPlan, bindTrainingPlan, configureTrainingPlan, clearTrainingPlan, closeTrainingPlanEditor } from './training-plan.js';
let draft = null;
let editorLocale;
let returnFocusId;
let returnNewSection;
let message = '';
let photoJob = null;

function moduleError() {
  if (moduleStore.error === 'MODULE_CONFLICT') return t('记录已被其他成员修改，请刷新后重新打开编辑。');
  if (moduleStore.error === 'INVALID_MODULE_ENTRY') return t('请检查必填内容、日期和人数。');
  if (moduleStore.error === 'MODULE_PHOTO_LIMIT') return t('每项活动最多上传 4 张照片。');
  if (moduleStore.error === 'MODULE_PHOTO_TYPE') return t('请选择 JPG、PNG 或 WebP 图片。');
  if (['MODULE_PHOTO_SIZE','MODULE_PHOTOS_TOO_LARGE'].includes(moduleStore.error)) return t('图片过大，请选择小于 15 MB 的图片。');
  if (['MODULE_PHOTO_READ','INVALID_MODULE_PHOTOS'].includes(moduleStore.error)) return t('无法读取图片，请重新选择有效图片。');
  if (['SIGN_IN_REQUIRED', 'INVALID_SESSION'].includes(moduleStore.error)) return t('会话无效，请重新输入密码');
  if (moduleStore.error === 'TASKS_NOT_CONFIGURED') return t('共享任务数据库尚未配置，请联系管理员');
  return t('暂时无法读取或保存记录，请重试。');
}

export function renderBasicModule(type) {
  if (type === 'relations') return renderRelations();
  const training = type === 'training';
  const rows = moduleStore.rows(type);
  const done = rows.filter(item => item.status === '已完成').length;
  const writable = moduleStore.status === 'ready';
  const busy = ['loading', 'saving'].includes(moduleStore.status);
  return `<div data-basic-module="${type}">` + heading(training ? '培训管理' : '员工关系', training ? '帮助员工成长，让每一次学习都有收获。' : '连接团队与员工，共建有温度的工作环境。', `<button class="btn btn-light" data-module-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-module-new ${writable ? '' : 'disabled'}>${icon('plus-lg')}${t(training ? '新增培训' : '新增员工关系事项')}</button>`) + `<div class="mode-strip"><span>${icon('info-circle')}${t(moduleStore.mode === 'demo' ? '演示模式：培训及员工关系更改保存在此浏览器。' : '培训及员工关系记录共享保存，可随时新增和编辑。')}</span></div>${moduleStore.error ? `<div class="auth-feedback error" role="alert">${moduleError()}</div>` : ''}${message ? `<div class="auth-feedback success" role="status">${e(t(message))}</div>` : ''}<div class="kpi-grid basic-stats">${[
    { label: training ? '培训计划' : '服务与活动', value: rows.length, icon: training ? 'mortarboard' : 'people' },
    { label: '待开展 / 进行中', value: rows.length - done, icon: 'clock-history', color: 'orange', tone: 'warning' },
    { label: '已完成', value: done, icon: 'check2-circle', color: 'green', tone: 'positive' },
  ].map(data => kpi({ ...data, value:moduleStore.loaded ? data.value : '—', unit: '项', meta: t('当前计划') })).join('')}</div>
    ${training ? renderSeedInstructors() : ''}
    <section class="panel"><div class="panel-head"><h2>${t(training ? '培训计划清单' : '员工关系工作清单')}</h2><span class="tag blue">${t(moduleStore.mode === 'demo' ? '示例工作区' : '共享团队工作区')}</span></div>
    <div class="table-responsive mt-3"><table class="table basic-module-table"><caption class="visually-hidden">${t(training ? '培训计划清单' : '员工关系工作清单')}</caption>
    <thead><tr>${[training ? '培训项目' : '工作事项', '类别', '责任人', ...(training ? ['计划人数', '完成日期'] : ['计划日期']), '状态', '活动照片', '操作'].map(label => `<th scope="col">${t(label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.map(row => moduleRow(row, training, writable)).join('') : `<tr><td colspan="${training ? 8 : 7}" class="text-center py-5 text-secondary">${t(busy ? '正在加载…' : '暂无数据')}</td></tr>`}</tbody></table></div></section>${training ? renderTrainingPlan() : ''}</div>`;
}

function modulePhotoCell(row, writable) {
  const photos = row.photos || [];
  const completed = row.status === '已完成';
  return photos.length ? `<button class="module-photo-link" data-module-images="${e(row.id)}" aria-label="${e(t('查看 {title} 的活动照片', {title:row.title}))}" ${writable ? '' : 'disabled'}><img src="${e(photos[0].dataUrl)}" alt="${e(photos[0].name)}" loading="lazy"><span>${t('查看照片（{count}）', {count:photos.length})}</span></button>`
    : completed ? `<button class="btn btn-light module-add-photo" data-module-images="${e(row.id)}" aria-label="${e(t('为 {title} 添加活动照片', {title:row.title}))}" ${writable ? '' : 'disabled'}>${icon('image')}${t('添加照片')}</button>` : `<span class="text-secondary">${t('完成后可上传')}</span>`;
}

function moduleRow(row, training, writable) {
  const completed = row.status === '已完成';
  return `<tr><td data-user-content>${e(row.title)}</td><td data-user-content><span class="tag ${training ? 'purple' : 'blue'}">${e(row.type)}</span></td><td data-user-content>${e(row.owner)}</td>
    ${training ? `<td>${number(row.count)} ${t('人')}</td><td class="date-cell">${dateLabel(row.completionDate)}</td>` : `<td class="date-cell">${dateLabel(row.date)}</td>`}
    <td><span class="tag ${completed ? 'green' : 'orange'}">${t(row.status)}</span></td><td class="module-photo-cell">${modulePhotoCell(row,writable)}</td>
    <td><button class="btn btn-primary" data-module-edit="${e(row.id)}" aria-label="${e(t('编辑 {title}', {title:row.title}))}" ${writable ? '' : 'disabled'}>${icon('pencil-square')}${t('编辑')}</button></td></tr>`;
}

const caseStatus = status => ({'待开展':'待处理','筹备中':'筹备中','进行中':'处理中','已完成':'已完成'}[status] || status);

function renderRelations() {
  const rows = moduleStore.rows('relations');
  const writable = moduleStore.status === 'ready';
  const busy = ['loading','saving'].includes(moduleStore.status);
  const cases = rows.filter(row => relationSection(row) === 'cases');
  const legacyPanel = relationsSummaryStore.mode==='live' || relationsSummaryStore.record ? '' :
    `<details class="relations-manual-records"><summary>${t('已保存的手动记录')} (${number(cases.length)})</summary>${relationPanel('cases',cases,writable,busy)}</details>`;
  const activities = rows.filter(row => relationSection(row) === 'activities');
  const sourceWeek=currentRelationsSummary();
  return `<div data-basic-module="relations">` + heading('员工关系','',`<button class="btn btn-light" data-module-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button>`)
    + `
    ${moduleStore.error ? `<div class="auth-feedback error" role="alert">${moduleError()}</div>` : ''}${message ? `<div class="auth-feedback success" role="status">${e(t(message))}</div>` : ''}
    ${eventStats([
      {label:'本周咨询与投诉',value:sourceWeek ? sourceWeek.consultations+sourceWeek.complaints : null,icon:'chat-left-text-fill',source:true},
      {label:'员关活动',value:activities.length,icon:'calendar-event-fill',color:'blue'},
      {label:'已完成',value:activities.filter(row=>row.status === '已完成').length,icon:'check-circle-fill',color:'green',tone:'positive'},
    ].map(data=>kpi({...data,value:(data.source ? relationsSummaryStore.loaded : moduleStore.loaded) ? data.value : '—',unit:'项',meta:null})).join(''))}`
    + eventTables() + renderRelationsSummary() + legacyPanel + relationPanel('activities',activities,writable,busy)
    + renderActivityPlan() + '</div>';
}

function relationPanel(section, rows, writable, busy) {
  const cases = section === 'cases';
  const title = cases ? '咨询与异常处理' : '员关活动';
  const columns = cases ? ['问题','日期','类型','DRI（负责人）','完成情况','操作'] : ['活动名称','负责人','人数','活动日期','状态','活动照片','操作'];
  return `<section class="panel relations-section" data-relation-section="${section}" aria-labelledby="relation-${section}-title"><div class="panel-head"><div class="relations-section-heading"><span class="kpi-icon ${cases ? '' : 'purple'}">${icon(cases ? 'chat-left-text' : 'calendar-event')}</span><div><h2 id="relation-${section}-title">${t(title)}</h2><p>${t(cases ? '记录咨询、异常与处理进展。' : '安排员工活动，保存完成记录与活动照片。')}</p></div></div><button class="btn btn-primary" data-module-new="${section}" ${writable ? '' : 'disabled'}>${icon('plus-lg')}${t(cases ? '新增咨询 / 异常' : '新增员关活动')}</button></div>
    <div class="table-responsive"><table class="table basic-module-table relation-${section}-table"><caption class="visually-hidden">${t(title)}</caption><thead><tr>${columns.map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(row=>{
      const status = `<span class="tag ${row.status === '已完成' ? 'green' : 'orange'}">${t(cases ? caseStatus(row.status) : row.status)}</span>`;
      return `<tr><td data-user-content>${e(row.title)}</td>${cases ? `<td class="date-cell">${dateLabel(row.date)}</td><td><span class="tag ${row.type === '异常' ? 'orange' : 'blue'}">${t(row.type)}</span></td><td data-user-content>${e(row.owner)}</td><td>${status}${row.completionNotes ? `<p class="relation-completion-notes" data-user-content>${e(row.completionNotes)}</p>` : ''}</td>` : `<td data-user-content>${e(row.owner)}</td><td>${number(row.count)}</td><td class="date-cell">${dateLabel(row.date)}</td><td>${status}</td><td class="module-photo-cell">${modulePhotoCell(row,writable)}</td>`}<td><div class="module-row-actions"><button class="btn btn-primary${cases ? '' : ' module-icon-action'}" data-module-edit="${e(row.id)}" aria-label="${e(t('编辑 {title}', {title:row.title}))}" ${writable ? '' : 'disabled'}>${icon('pencil-square')}${cases ? t('编辑') : ''}</button>${cases ? '' : `<button class="btn btn-outline-danger module-icon-action" data-module-delete="${e(row.id)}" aria-label="${e(t('删除 {title}', {title:row.title}))}" ${writable ? '' : 'disabled'}>${icon('trash')}</button>`}</div></td></tr>`;
    }).join('') : `<tr><td colspan="${cases ? 6 : 7}" class="text-center py-5 text-secondary">${t(busy ? '正在加载…' : '暂无数据')}</td></tr>`}</tbody></table></div></section>`;
}

function photoGallery() {
  return (draft.photos || []).map(photo => `<figure class="module-photo-preview"><img src="${e(photo.dataUrl)}" alt="${e(photo.name)}"><figcaption data-user-content>${e(photo.name)}</figcaption><button type="button" class="btn btn-light" data-module-remove-photo="${e(photo.id)}" aria-label="${e(t('移除照片 {name}', {name:photo.name}))}">${icon('x-lg')}${t('移除照片')}</button></figure>`).join('');
}

function editorForm() {
  if (draft.action === 'delete') return `<form data-module-form><div class="staffing-editor-heading"><h2 id="module-editor-title">${t('删除员关活动')}</h2><button type="button" class="btn-close" data-module-cancel aria-label="${t('关闭')}"></button></div><div class="module-editor-fields"><p class="module-delete-warning">${t('确定删除此活动？活动记录及照片将一并删除，且无法恢复。')}</p><strong class="module-delete-warning" data-user-content>${e(draft.title)}</strong><div class="auth-feedback error" data-module-error role="alert" hidden></div></div><div class="staffing-editor-footer"><button type="button" class="btn btn-light" data-module-cancel>${t('取消')}</button><button type="submit" class="btn btn-danger"><span data-module-save-label>${t('确认删除')}</span></button></div></form>`;
  const training = draft.module === 'training';
  const cases = !training && relationSection(draft) === 'cases';
  const statuses = cases ? moduleStatuses.filter(status => status !== '筹备中' || draft.status === status) : moduleStatuses;
  const input = (name, label, type='text', limit=100, required=true) => `<label>${t(label)}<input class="form-control" name="${name}" type="${type}" ${type === 'number' ? 'min="0" max="1000000" step="1"' : `maxlength="${limit}" ${required ? 'required' : ''}`} value="${e(draft[name] ?? '')}"></label>`;
  return `<form data-module-form><div class="staffing-editor-heading"><h2 id="module-editor-title">${t(draft.revision ? '编辑记录' : training ? '新增培训' : cases ? '新增咨询 / 异常' : '新增员关活动')}</h2><button type="button" class="btn-close" data-module-cancel aria-label="${t('关闭')}"></button></div>
    <div class="module-editor-fields">${input('title', training ? '培训项目' : cases ? '问题' : '活动名称', 'text', 200)}
    ${training ? input('type', '类别', 'text', 80) : !cases && (relationsSummaryStore.mode==='live' || relationsSummaryStore.record) ? '' : `<label>${t('所属分类')}<select class="form-select" name="relationSection"><option value="cases" ${cases ? 'selected' : ''}>${t('咨询与异常处理')}</option><option value="activities" ${cases ? '' : 'selected'}>${t('员关活动')}</option></select></label>`}
    ${cases ? `<label>${t('类型')}<select class="form-select" name="type">${relationCaseTypes.map(type=>`<option value="${type}" ${draft.type === type ? 'selected' : ''}>${t(type)}</option>`).join('')}</select></label>` : ''}
    ${input('owner', training ? '责任人' : cases ? 'DRI（负责人）' : '负责人')}
    ${training ? input('count', '人数', 'number') + input('completionDate', '完成日期', 'date', 100, false) : input('date', cases ? '日期' : '活动日期', 'date') + (cases ? '' : input('count','人数','number') + input('completionDate','完成日期','date',100,false))}
    <label>${t(cases ? '完成情况' : '状态')}<select class="form-select" name="status">${statuses.map(status => `<option value="${status}" ${status === draft.status ? 'selected' : ''}>${t(cases ? caseStatus(status) : status)}</option>`).join('')}</select></label>
    ${cases ? `<label class="relation-notes-field">${t('处理进展与结果')}<textarea class="form-control" name="completionNotes" rows="4" maxlength="2000" placeholder="${t('填写处理进展或完成结果（选填）')}">${e(draft.completionNotes || '')}</textarea></label>` : ''}
    <section class="module-photo-editor" data-module-photo-editor aria-labelledby="module-photo-title"><h3 id="module-photo-title">${t('活动照片')}</h3><p data-module-photo-hint>${t('活动完成后可上传照片，保存记录后照片会一并保存。')}</p>
    <div class="module-photo-gallery" data-module-photo-gallery>${photoGallery()}</div>
    <label data-module-photo-upload>${t('选择活动照片')}<input class="form-control" type="file" accept="image/jpeg,image/png,image/webp" multiple data-module-photo-files><small>${t('最多 4 张，每张原图不超过 15 MB；系统会自动压缩。')}</small></label>
    <p data-module-photo-progress role="status" hidden>${t('正在处理照片…')}</p></section>
    <div class="auth-feedback error" data-module-error role="alert" hidden></div></div>
    <div class="staffing-editor-footer"><p>${t(moduleStore.mode === 'demo' ? '记录保存在此浏览器。' : '记录共享保存，重新打开仍可查看。')}</p><button type="button" class="btn btn-light" data-module-cancel>${t('取消')}</button><button type="submit" class="btn btn-primary">${icon('check2-circle')}<span data-module-save-label>${t('保存记录')}</span></button></div></form>`;
}

export function closeBasicModuleEditor(page) {
  closeTrainingPlanEditor(page);
  closeSeedInstructorEditor(page);
  if (draft && draft.module === page) return;
  draft = null;
  photoJob = null;
  if (typeof document === 'undefined') return;
  const modal = document.querySelector('#module-editor');
  if (modal?.open) modal.close();
  else modal?.replaceChildren();
}

export function configureBasicModules(config) { message = ''; closeBasicModuleEditor(); configureSeedInstructors(config); configureTrainingPlan(config); moduleStore.configure(config); }
export function clearBasicModules() { resetEvents(); clearActivityPlan(); message = ''; closeBasicModuleEditor(); clearSeedInstructors(); clearTrainingPlan(); moduleStore.clear(); }

function syncEditor() {
  if (!draft) return;
  let modal = document.querySelector('#module-editor');
  if (!modal) {
    modal = document.createElement('dialog'); modal.id = 'module-editor'; modal.className = 'staffing-modal module-editor';
    modal.setAttribute('aria-labelledby', 'module-editor-title');
    modal.addEventListener('cancel', event => { if (moduleStore.status === 'saving') event.preventDefault(); });
    modal.addEventListener('close', () => {
      if (modal.open) return;
      draft = null; photoJob = null; modal.replaceChildren();
      const selector = returnFocusId ? `[data-module-edit="${returnFocusId}"]` : returnNewSection ? `[data-module-new="${returnNewSection}"]` : '[data-module-new]';
      (document.querySelector(selector) || document.querySelector('[data-module-new="activities"]'))?.focus();
    });
    document.body.append(modal);
  }
  if (!modal.querySelector('form') || editorLocale !== getLocale()) {
    modal.innerHTML = editorForm(); editorLocale = getLocale();
    modal.querySelectorAll('[data-module-cancel]').forEach(button => button.addEventListener('click', () => { if (moduleStore.status !== 'saving') closeBasicModuleEditor(); }));
    const form = modal.querySelector('form');
    const updateDraft = event => {
      if (!draft) return;
      const {name, value} = event.target;
      if (name === 'relationSection' && draft.module === 'relations' && ['cases','activities'].includes(value)) {
        if (value === draft.relationSection) return;
        draft[draft.relationSection === 'cases' ? 'caseType' : 'activityType'] = draft.type;
        draft.relationSection = value;
        draft.type = value === 'cases' ? (draft.caseType || '咨询') : (draft.activityType || '员工活动');
        form.remove(); syncEditor(); modal.querySelector('[name="relationSection"]').focus(); return;
      }
      const previousStatus = draft.status;
      if (['title', 'type', 'owner', 'date', 'completionDate', 'completionNotes', 'status', 'count'].includes(name)) draft[name] = name === 'count' ? (value === '' ? null : Number(value)) : value;
      if (name === 'status' && value === '已完成' && previousStatus !== value && !draft.completionDate
        && (draft.module === 'training' || relationSection(draft) === 'activities')) {
        draft.completionDate = today();
        const field = modal.querySelector('[name="completionDate"]');
        if (field) field.value = draft.completionDate;
      }
      if (name === 'status') syncEditor();
    };
    form.addEventListener('input', updateDraft); form.addEventListener('change', updateDraft);
    form.querySelector('[data-module-photo-files]')?.addEventListener('change', attachPhotos);
    form.querySelector('[data-module-photo-gallery]')?.addEventListener('click', event => {
      const button = event.target.closest('[data-module-remove-photo]');
      if (!button || !draft || photoJob || moduleStore.status !== 'ready') return;
      draft.photos = draft.photos.filter(photo => photo.id !== button.dataset.moduleRemovePhoto);
      moduleStore.error = ''; syncEditor();
      modal.querySelector('[data-module-photo-files]').focus();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (moduleStore.status !== 'ready' || photoJob) return;
      const submitted = draft; const epoch = moduleStore.epoch;
      try {
        const saved = submitted.action === 'delete' ? await moduleStore.remove(submitted) : await moduleStore.save(submitted);
        if (!saved || draft !== submitted || epoch !== moduleStore.epoch) return;
        message = submitted.action === 'delete' ? '活动已删除' : '记录已保存'; closeBasicModuleEditor(); moduleStore.emit();
      } catch (error) {
        if (draft !== submitted || epoch !== moduleStore.epoch) return;
        moduleStore.error = error.code || error.message || 'MODULE_UNAVAILABLE';
        syncEditor();
      }
    });
  }
  const saving = moduleStore.status === 'saving';
  if (draft.action === 'delete') {
    modal.querySelectorAll('button').forEach(control => { control.disabled = saving; });
    modal.querySelector('[type="submit"]').disabled = moduleStore.status !== 'ready';
    modal.querySelector('[data-module-save-label]').textContent = t(saving ? '正在删除…' : '确认删除');
    const feedback = modal.querySelector('[data-module-error]');
    feedback.hidden = !moduleStore.error; feedback.textContent = moduleStore.error ? moduleError() : '';
    localize(modal);
    if (!modal.open) { modal.showModal(); modal.querySelector('[data-module-cancel]').focus(); }
    return;
  }
  const processing = photoJob?.entry === draft;
  const completed = draft.status === '已完成';
  const allowsPhotos = draft.module === 'training' || relationSection(draft) === 'activities';
  modal.querySelector('[data-module-photo-gallery]').innerHTML = photoGallery();
  modal.querySelector('[data-module-photo-editor]').hidden = !allowsPhotos || (!completed && !draft.photos?.length);
  modal.querySelector('[data-module-photo-upload]').hidden = !allowsPhotos || !completed;
  modal.querySelector('[data-module-photo-progress]').hidden = !processing;
  modal.querySelectorAll('input, select, textarea, button').forEach(control => { control.disabled = saving || (processing && !control.hasAttribute('data-module-cancel')); });
  modal.querySelector('[data-module-photo-files]').disabled = moduleStore.status !== 'ready' || processing || !allowsPhotos || !completed || (draft.photos?.length || 0) >= maxModulePhotos;
  modal.querySelectorAll('[data-module-remove-photo]').forEach(button => { button.disabled = moduleStore.status !== 'ready' || processing; });
  modal.querySelector('[type="submit"]').disabled = moduleStore.status !== 'ready' || processing;
  modal.querySelector('[data-module-save-label]').textContent = t(saving ? '正在保存…' : '保存记录');
  const feedback = modal.querySelector('[data-module-error]');
  feedback.hidden = !moduleStore.error; feedback.textContent = moduleStore.error ? moduleError() : '';
  localize(modal);
  if (!modal.open) { modal.showModal(); modal.querySelector('[name="title"]').focus(); }
}

async function attachPhotos(event) {
  const input = event.target;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!draft || draft.status !== '已完成' || (draft.module === 'relations' && relationSection(draft) !== 'activities') || !files.length || photoJob || moduleStore.status !== 'ready') return;
  if ((draft.photos?.length || 0) + files.length > maxModulePhotos) {
    moduleStore.error = 'MODULE_PHOTO_LIMIT'; syncEditor(); return;
  }
  const job = {entry:draft, epoch:moduleStore.epoch};
  photoJob = job; moduleStore.error = ''; syncEditor();
  try {
    const photos = [];
    for (const file of files) {
      photos.push(await prepareModulePhoto(file));
      if (photoJob !== job || draft !== job.entry || moduleStore.epoch !== job.epoch) return;
    }
    draft.photos = [...(draft.photos || []), ...photos];
  } catch (error) {
    if (photoJob === job && draft === job.entry && moduleStore.epoch === job.epoch) moduleStore.error = error.message || 'MODULE_PHOTO_READ';
  } finally {
    if (photoJob === job) { photoJob = null; syncEditor(); }
  }
}

export function bindBasicModule(type) {
  const root = document.querySelector(`[data-basic-module="${type}"]`);
  if (!root) return;
  if (type === 'training') { bindSeedInstructors(root); bindTrainingPlan(root); }
  if (type === 'relations') bindActivityPlan(root, moduleStore.mode);
  root.querySelector('[data-module-refresh]').addEventListener('click', () => { message = ''; moduleStore.load({refresh:true}); if(type==='relations')relationsSummaryStore.load({refresh:true}); if(type==='training'){root.querySelector('[data-seed-refresh]')?.click();root.querySelector('[data-training-refresh]')?.click();} });
  const open = entry => { if (entry.module === 'relations') entry.relationSection = relationSection(entry); draft = entry; message = ''; moduleStore.error = ''; syncEditor(); };
  root.querySelectorAll('[data-module-new]').forEach(button=>button.addEventListener('click', () => {
    returnFocusId = null;
    returnNewSection = button.dataset.moduleNew || null;
    open({id:crypto.randomUUID(), module:type, ...(type === 'relations' ? {relationSection:returnNewSection,completionNotes:''} : {}), title:'', type:type === 'training' ? '' : returnNewSection === 'cases' ? '咨询' : '员工活动', owner:'', date:type === 'training' ? null : today(), completionDate:null, count:null, photos:[], status:'待开展', revision:null});
  }));
  root.querySelectorAll('[data-module-edit], [data-module-images]').forEach(button => button.addEventListener('click', () => {
    const entry = moduleStore.rows(type).find(row => row.id === (button.dataset.moduleEdit || button.dataset.moduleImages));
    if (entry) {
      returnFocusId = entry.id; open(structuredClone(entry));
      if (button.hasAttribute('data-module-images')) document.querySelector('[data-module-photo-files]')?.focus();
    }
  }));
  root.querySelectorAll('[data-module-delete]').forEach(button => button.addEventListener('click', () => {
    if (moduleStore.status !== 'ready') return;
    const entry = moduleStore.rows(type).find(row => row.id === button.dataset.moduleDelete);
    if (entry && type === 'relations' && relationSection(entry) === 'activities') {
      returnFocusId = entry.id; returnNewSection = 'activities';
      open({...structuredClone(entry), action:'delete'});
    }
  }));
  syncEditor();
  if (moduleStore.status === 'idle') moduleStore.load();
}
export function renderModules() {
  return heading('职能模块', '围绕人力资源核心职能，连接团队每一项工作。') + `<div class="module-directory">${[
    ['dl', 'person-plus', '', 'DL 招募管理', '直接员工招聘的编制、在职、每日新招与每周需求。'],
    ['idl', 'person-badge', 'purple', 'IDL 招募管理', 'BU1、BU3 与周边的招聘需求和工作进度。'],
    ['training', 'mortarboard', 'green', '培训管理', '查看培训计划、学习活动与培训安排。'],
    ['relations', 'people', 'orange', '员工关系', '跟进员工沟通、员工关怀与服务活动。'],
  ].map(([page, name, color, title, description]) => `<section class="panel directory-card"><span class="kpi-icon ${color}">${icon(name)}</span><h2>${title}</h2><p>${description}</p><a href="#${page}" class="btn btn-light">进入模块</a></section>`).join('')}</div>`;
}
