import { heading, icon, kpi, number, escapeHtml as e, dateLabel, today } from './utils.js';
import { moduleStore } from './module-store.js';
import { moduleStatuses } from './module-model.js';
import { t, getLocale, localize } from './i18n.js';
let draft = null;
let editorLocale;
let returnFocusId;
let message = '';

function moduleError() {
  if (moduleStore.error === 'MODULE_CONFLICT') return t('记录已被其他成员修改，请刷新后重新打开编辑。');
  if (moduleStore.error === 'INVALID_MODULE_ENTRY') return t('请检查必填内容、日期和人数。');
  if (['SIGN_IN_REQUIRED', 'INVALID_SESSION'].includes(moduleStore.error)) return t('会话无效，请重新输入密码');
  if (moduleStore.error === 'TASKS_NOT_CONFIGURED') return t('共享任务数据库尚未配置，请联系管理员');
  return t('暂时无法读取或保存记录，请重试。');
}

export function renderBasicModule(type) {
  const training = type === 'training';
  const rows = moduleStore.rows(type);
  const done = rows.filter(item => item.status === '已完成').length;
  const writable = moduleStore.status === 'ready';
  const busy = ['loading', 'saving'].includes(moduleStore.status);
  return `<div data-basic-module="${type}">` + heading(training ? '培训管理' : '员工关系', training ? '帮助员工成长，让每一次学习都有收获。' : '连接团队与员工，共建有温度的工作环境。', `<button class="btn btn-light" data-module-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-module-new ${writable ? '' : 'disabled'}>${icon('plus-lg')}${t(training ? '新增培训' : '新增员工关系事项')}</button>`) + `<div class="mode-strip"><span>${icon('info-circle')}${t(moduleStore.mode === 'demo' ? '演示模式：培训及员工关系更改保存在此浏览器。' : '培训及员工关系记录共享保存，可随时新增和编辑。')}</span></div>${moduleStore.error ? `<div class="auth-feedback error" role="alert">${moduleError()}</div>` : ''}${message ? `<div class="auth-feedback success" role="status">${e(t(message))}</div>` : ''}<div class="kpi-grid basic-stats">${[
    { label: training ? '培训计划' : '服务与活动', value: rows.length, icon: training ? 'mortarboard' : 'people' },
    { label: '待开展 / 进行中', value: rows.length - done, icon: 'clock-history', color: 'orange' },
    { label: '已完成', value: done, icon: 'check2-circle', color: 'green' },
  ].map(data => kpi({ ...data, value:moduleStore.loaded ? data.value : '—', unit: '项', meta: t('当前计划') })).join('')}</div><section class="panel"><div class="panel-head"><h2>${t(training ? '培训计划清单' : '员工关系工作清单')}</h2><span class="tag blue">${t(moduleStore.mode === 'demo' ? '示例工作区' : '共享团队工作区')}</span></div><div class="table-responsive mt-3"><table class="table basic-module-table"><caption class="visually-hidden">${t(training ? '培训计划清单' : '员工关系工作清单')}</caption><thead><tr>${[training ? '培训项目' : '工作事项', '类别', '责任人', '计划日期', ...(training ? ['计划人数', '完成日期'] : []), '状态', '操作'].map(label => `<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(row => `<tr><td data-user-content>${e(row.title)}</td><td data-user-content><span class="tag ${training ? 'purple' : 'blue'}">${e(row.type)}</span></td><td data-user-content>${e(row.owner)}</td><td>${dateLabel(row.date)}</td>${training ? `<td>${number(row.count)} ${t('人')}</td><td>${dateLabel(row.completionDate)}</td>` : ''}<td><span class="tag ${row.status === '已完成' ? 'green' : 'orange'}">${t(row.status)}</span></td><td><button class="btn btn-primary" data-module-edit="${e(row.id)}" aria-label="${e(t('编辑 {title}', {title:row.title}))}" ${writable ? '' : 'disabled'}>${icon('pencil-square')}${t('编辑')}</button></td></tr>`).join('') : `<tr><td colspan="${training ? 8 : 6}" class="text-center py-5 text-secondary">${t(busy ? '正在加载…' : '暂无数据')}</td></tr>`}</tbody></table></div></section></div>`;
}

function editorForm() {
  const training = draft.module === 'training';
  const input = (name, label, type='text', limit=100, required=true) => `<label>${t(label)}<input class="form-control" name="${name}" type="${type}" ${type === 'number' ? 'min="0" max="1000000" step="1"' : `maxlength="${limit}" ${required ? 'required' : ''}`} value="${e(draft[name] ?? '')}"></label>`;
  return `<form data-module-form><div class="staffing-editor-heading"><h2 id="module-editor-title">${t(draft.revision ? '编辑记录' : training ? '新增培训' : '新增员工关系事项')}</h2><button type="button" class="btn-close" data-module-cancel aria-label="${t('关闭')}"></button></div><div class="module-editor-fields">${input('title', training ? '培训项目' : '工作事项', 'text', 200)}${input('type', '类别', 'text', 80)}${input('owner', '责任人')}${input('date', '计划日期', 'date')}${training ? input('count', '计划人数', 'number') + input('completionDate', '完成日期', 'date', 100, false) : ''}<label>${t('状态')}<select class="form-select" name="status">${moduleStatuses.map(status => `<option value="${status}" ${status === draft.status ? 'selected' : ''}>${t(status)}</option>`).join('')}</select></label><div class="auth-feedback error" data-module-error role="alert" hidden></div></div><div class="staffing-editor-footer"><button type="button" class="btn btn-light" data-module-cancel>${t('取消')}</button><button type="submit" class="btn btn-primary">${icon('check2-circle')}<span data-module-save-label>${t('保存记录')}</span></button></div></form>`;
}

export function closeBasicModuleEditor(page) {
  if (draft && draft.module === page) return;
  draft = null;
  if (typeof document === 'undefined') return;
  const modal = document.querySelector('#module-editor');
  if (modal?.open) modal.close();
  else modal?.replaceChildren();
}

export function configureBasicModules(config) { message = ''; closeBasicModuleEditor(); moduleStore.configure(config); }
export function clearBasicModules() { message = ''; closeBasicModuleEditor(); moduleStore.clear(); }

function syncEditor() {
  if (!draft) return;
  let modal = document.querySelector('#module-editor');
  if (!modal) {
    modal = document.createElement('dialog'); modal.id = 'module-editor'; modal.className = 'staffing-modal module-editor';
    modal.setAttribute('aria-labelledby', 'module-editor-title');
    modal.addEventListener('cancel', event => { if (moduleStore.status === 'saving') event.preventDefault(); });
    modal.addEventListener('close', () => {
      if (modal.open) return;
      draft = null; modal.replaceChildren();
      const selector = returnFocusId ? `[data-module-edit="${returnFocusId}"]` : '[data-module-new]';
      document.querySelector(selector)?.focus();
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
      if (['title', 'type', 'owner', 'date', 'completionDate', 'status', 'count'].includes(name)) draft[name] = name === 'count' ? (value === '' ? null : Number(value)) : value;
    };
    form.addEventListener('input', updateDraft); form.addEventListener('change', updateDraft);
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (moduleStore.status !== 'ready') return;
      const submitted = draft; const epoch = moduleStore.epoch;
      try {
        const saved = await moduleStore.save(submitted);
        if (!saved || draft !== submitted || epoch !== moduleStore.epoch) return;
        message = '记录已保存'; closeBasicModuleEditor(); moduleStore.emit();
      } catch (error) {
        if (draft !== submitted || epoch !== moduleStore.epoch) return;
        moduleStore.error = error.code || error.message || 'MODULE_UNAVAILABLE';
        syncEditor();
      }
    });
  }
  const saving = moduleStore.status === 'saving';
  modal.querySelectorAll('input, select, button').forEach(control => { control.disabled = saving; });
  modal.querySelector('[type="submit"]').disabled = moduleStore.status !== 'ready';
  modal.querySelector('[data-module-save-label]').textContent = t(saving ? '正在保存…' : '保存记录');
  const feedback = modal.querySelector('[data-module-error]');
  feedback.hidden = !moduleStore.error; feedback.textContent = moduleStore.error ? moduleError() : '';
  localize(modal);
  if (!modal.open) { modal.showModal(); modal.querySelector('[name="title"]').focus(); }
}

export function bindBasicModule(type) {
  const root = document.querySelector(`[data-basic-module="${type}"]`);
  if (!root) return;
  root.querySelector('[data-module-refresh]').addEventListener('click', () => { message = ''; moduleStore.load({refresh:true}); });
  const open = entry => { draft = entry; message = ''; moduleStore.error = ''; syncEditor(); };
  root.querySelector('[data-module-new]').addEventListener('click', () => {
    returnFocusId = null;
    open({id:crypto.randomUUID(), module:type, title:'', type:'', owner:'', date:today(), completionDate:null, count:null, status:'待开展', revision:null});
  });
  root.querySelectorAll('[data-module-edit]').forEach(button => button.addEventListener('click', () => {
    const entry = moduleStore.rows(type).find(row => row.id === button.dataset.moduleEdit);
    if (entry) { returnFocusId = entry.id; open(structuredClone(entry)); }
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
