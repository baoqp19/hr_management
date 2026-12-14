import { seedInstructors } from '../data/seed-instructors.js';
import { escapeHtml as e, icon, number } from './utils.js';
import { t, getLocale, localize } from './i18n.js';
import { seedInstructorStore } from './seed-instructors-store.js';
import { seedFields, seedSheetView } from './seed-instructors-model.js';

let selectedSheet = seedInstructors.sheets[0].id;
let draft = null;
let editorLocale;
let editorError = '';
let message = '';
let returnFocus;

const summaryStyles = [
  ['people-fill', 'total'],
  ['mortarboard-fill', 'beginner-progress'],
  ['graph-up-arrow', 'completed'],
  ['mortarboard', 'intermediate-progress'],
  ['award', 'completed']
];

function summaryCard([label, value], index) {
  const [symbol, tone] = summaryStyles[index];
  return `<article class="seed-stat seed-stat--${tone}"><span class="seed-stat-icon" aria-hidden="true">${icon(symbol)}</span><div class="seed-stat-content"><span class="seed-stat-label" data-source-content>${e(label)}</span><strong>${number(value)}<small>${t('人')}</small></strong></div></article>`;
}

function errorText(code = seedInstructorStore.error) {
  if (code === 'SEED_CONFLICT') return t('数据已被其他成员修改，请取消编辑、刷新后重新编辑。');
  if (code === 'INVALID_SEED_DATA') return t('请填写部门名称，人数须为 0 到 1000000 的整数。');
  if (['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(code)) return t('会话无效，请重新输入密码');
  return t('暂时无法读取或保存种子教官数据，请重试。');
}

function sheetTable(sheet) {
  const writable = seedInstructorStore.status === 'ready';
  const rowHtml = (row, index) => `<tr>${row.map((value, column) => {
    const tag = column === 0 ? 'th' : 'td';
    return `<${tag}${column === 0 ? ' scope="row"' : ''}${typeof value === 'number' ? ' class="seed-number"' : ''}${column === 7 ? ' class="seed-notes"' : ''}>${value == null ? '—' : typeof value === 'number' ? number(value) : e(value)}</${tag}>`;
  }).join('')}<td>${index === undefined ? '' : `<div class="seed-row-actions"><button class="btn btn-light" data-seed-edit="${e(seedInstructorStore.current().rows[index].id)}" ${writable ? '' : 'disabled'} aria-label="${e(t('编辑 {title}', {title:row[0]}))}">${icon('pencil-square')}${t('编辑')}</button><button class="btn btn-outline-danger" data-seed-delete="${e(seedInstructorStore.current().rows[index].id)}" ${writable ? '' : 'disabled'} aria-label="${e(t('删除 {title}', {title:row[0]}))}">${icon('trash')}${t('删除')}</button></div>`}</td></tr>`;
  return `<div class="table-responsive seed-table-scroll"><table class="table seed-table" data-source-content>
    <caption class="visually-hidden">${e(sheet.name)} — ${e(sheet.tableTitle || sheet.title)}</caption>
    <thead><tr>${sheet.columns.map(label => `<th scope="col">${e(label)}</th>`).join('')}<th scope="col">${t('操作')}</th></tr></thead>
    <tbody>${sheet.rows.length > 1 ? sheet.rows.slice(0, -1).map((row, index) => rowHtml(row, index)).join('') : `<tr><td colspan="${sheet.columns.length + 1}" class="text-center py-4 text-secondary">${t('暂无数据')}</td></tr>`}</tbody>
    <tfoot>${rowHtml(sheet.rows.at(-1))}</tfoot>
  </table></div>`;
}

export function renderSeedInstructors() {
  const busy = ['loading','saving'].includes(seedInstructorStore.status);
  const sheets = seedInstructors.sheets.map(sheet => seedSheetView(sheet, seedInstructorStore.record));
  return `<section class="panel seed-instructors" aria-labelledby="seed-instructors-title" data-seed-instructors>
    <div class="panel-head"><div class="seed-heading"><span class="kpi-icon purple">${icon('mortarboard')}</span><div>
      <h2 id="seed-instructors-title" data-source-content>种子教官</h2>
    </div></div><div class="seed-actions"><span class="tag purple">BU3</span><button class="btn btn-light" data-seed-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-seed-new ${seedInstructorStore.status === 'ready' && seedInstructorStore.current().rows.length < 100 ? '' : 'disabled'}>${icon('plus-lg')}${t('新增部门')}</button></div></div>
    ${seedInstructorStore.error ? `<div class="auth-feedback error seed-feedback" role="alert">${errorText()}</div>` : ''}
    ${message ? `<div class="auth-feedback success seed-feedback" role="status">${t(message)}</div>` : ''}
    ${!seedInstructorStore.loaded ? `<p class="seed-load-hint" role="status">${t(busy ? '正在加载已保存的数据…' : '尚未加载已保存的数据；当前显示 Excel 初始值。')}</p>` : ''}
    <div class="seed-tabs" role="tablist" aria-label="${e(t('种子教官工作表'))}">${seedInstructors.sheets.map(sheet => `<button type="button" role="tab" id="seed-tab-${sheet.id}" aria-controls="seed-panel-${sheet.id}" aria-selected="${sheet.id === selectedSheet}" tabindex="${sheet.id === selectedSheet ? 0 : -1}" data-seed-tab="${sheet.id}" data-source-content>${e(sheet.name)}</button>`).join('')}</div>
    ${sheets.map(sheet => `<div role="tabpanel" id="seed-panel-${sheet.id}" aria-labelledby="seed-tab-${sheet.id}" tabindex="0" ${sheet.id === selectedSheet ? '' : 'hidden'}>
      <div class="seed-sheet-heading"><h3 data-source-content>${e(sheet.title)}</h3>${sheet.summaryTitle ? `<p data-source-content>${e(sheet.summaryTitle)}</p>` : ''}</div>
      ${sheet.summary ? `<div class="seed-summary">${sheet.summary.map(summaryCard).join('')}</div><h4 class="seed-table-title" data-source-content>${e(sheet.tableTitle)}</h4>` : ''}
      ${sheetTable(sheet)}
    </div>`).join('')}
  </section>`;
}

export function bindSeedInstructors(root) {
  const section = root.querySelector('[data-seed-instructors]');
  if (!section) return;
  const tabs = [...section.querySelectorAll('[data-seed-tab]')];
  const select = tab => {
    selectedSheet = tab.dataset.seedTab;
    for (const item of tabs) {
      const active = item === tab;
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      section.querySelector(`#${item.getAttribute('aria-controls')}`).hidden = !active;
    }
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', event => {
      const next = { ArrowRight:(index + 1) % tabs.length, ArrowLeft:(index - 1 + tabs.length) % tabs.length, Home:0, End:tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[next]);
      tabs[next].focus();
    });
  });
  section.querySelector('[data-seed-refresh]').addEventListener('click', () => { message = ''; seedInstructorStore.load({refresh:true}); });
  section.querySelector('[data-seed-new]').addEventListener('click', () => {
    if (seedInstructorStore.status !== 'ready' || seedInstructorStore.current().rows.length >= 100) return;
    const record = structuredClone(seedInstructorStore.current());
    const row = {id:`department-${crypto.randomUUID()}`, department:'', notes:'', ...Object.fromEntries(seedFields.map(field => [field,null]))};
    record.rows.push(row);
    returnFocus = '[data-seed-new]';
    draft = {record, rowId:row.id, action:'add'};
    editorError = ''; message = ''; syncEditor();
  });
  section.querySelectorAll('[data-seed-edit], [data-seed-delete]').forEach(button => button.addEventListener('click', () => {
    if (seedInstructorStore.status !== 'ready') return;
    const deleting = button.hasAttribute('data-seed-delete');
    const rowId = button.dataset.seedDelete || button.dataset.seedEdit;
    returnFocus = deleting ? '[data-seed-new]' : `#seed-panel-${selectedSheet} [data-seed-edit="${rowId}"]`;
    draft = { record:structuredClone(seedInstructorStore.current()), rowId, action:deleting ? 'delete' : 'edit' };
    editorError = ''; message = ''; syncEditor();
  }));
  syncEditor();
  if (seedInstructorStore.status === 'idle') seedInstructorStore.load();
}

function editorForm() {
  const row = draft.record.rows.find(item => item.id === draft.rowId);
  const labels = seedInstructors.sheets[1].columns;
  if (draft.action === 'delete') return `<form data-seed-form><div class="staffing-editor-heading"><h2 id="seed-editor-title">${t('删除部门')}</h2><button type="button" class="btn-close" data-seed-cancel aria-label="${e(t('关闭'))}"></button></div><div class="seed-editor-fields"><p data-user-content>${e(row.department)}</p><div class="auth-feedback error" data-seed-error role="alert" hidden></div></div><div class="staffing-editor-footer seed-editor-footer"><div><button type="button" class="btn btn-light" data-seed-cancel>${t('取消')}</button><button type="submit" class="btn btn-danger"><span data-seed-save-label>${t('删除')}</span></button></div></div></form>`;
  return `<form data-seed-form><div class="staffing-editor-heading"><h2 id="seed-editor-title">${t(draft.action === 'add' ? '新增部门' : '编辑种子教官数据')}</h2><button type="button" class="btn-close" data-seed-cancel aria-label="${e(t('关闭'))}"></button></div>
    <div class="module-editor-fields seed-editor-fields"><label>${t('部门')}<input class="form-control" name="department" value="${e(row.department)}" required maxlength="100"></label>
    ${seedFields.map((field, index) => `<label><span data-source-content>${e(labels[index + 1])}</span><input class="form-control" type="number" inputmode="numeric" name="${field}" min="0" max="1000000" step="1" value="${row[field] ?? ''}"></label>`).join('')}
    <label class="seed-editor-notes"><span data-source-content>${e(labels[7])}</span><textarea class="form-control" name="notes" rows="4" maxlength="2000">${e(row.notes)}</textarea></label>
    <div class="auth-feedback error seed-editor-notes" data-seed-error role="alert" hidden></div></div>
    <div class="staffing-editor-footer seed-editor-footer"><div><button type="button" class="btn btn-light" data-seed-cancel>${t('取消')}</button><button type="submit" class="btn btn-primary"><span data-seed-save-label>${t('保存记录')}</span></button></div></div></form>`;
}

function syncEditor() {
  if (!draft || typeof document === 'undefined') return;
  let modal = document.querySelector('#seed-editor');
  if (!modal) {
    modal = document.createElement('dialog'); modal.id = 'seed-editor'; modal.className = 'staffing-modal module-editor';
    modal.setAttribute('aria-labelledby','seed-editor-title');
    modal.addEventListener('cancel', event => { if (seedInstructorStore.status === 'saving') event.preventDefault(); });
    modal.addEventListener('close', () => {
      if (modal.open) return;
      draft = null; modal.replaceChildren();
      if (returnFocus) document.querySelector(returnFocus)?.focus();
    });
    document.body.append(modal);
  }
  if (!modal.querySelector('form') || editorLocale !== getLocale()) {
    modal.innerHTML = editorForm(); editorLocale = getLocale();
    modal.querySelectorAll('[data-seed-cancel]').forEach(button => button.addEventListener('click', () => { if (seedInstructorStore.status !== 'saving') closeSeedInstructorEditor(); }));
    const form = modal.querySelector('form');
    const update = event => {
      if (!draft) return;
      const row = draft.record.rows.find(item => item.id === draft.rowId);
      const {name, value} = event.target;
      if (seedFields.includes(name)) row[name] = value === '' ? null : Number(value);
      else if (['department','notes'].includes(name)) row[name] = value;
    };
    form.addEventListener('input', update); form.addEventListener('change', update);
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (seedInstructorStore.status !== 'ready') return;
      const submitted = draft; const epoch = seedInstructorStore.epoch;
      editorError = '';
      try {
        const record = submitted.action === 'delete' ? {...submitted.record, rows:submitted.record.rows.filter(row => row.id !== submitted.rowId)} : submitted.record;
        const saved = await seedInstructorStore.save(record);
        if (!saved || draft !== submitted || epoch !== seedInstructorStore.epoch) return;
        message = submitted.action === 'delete' ? '部门已删除' : '种子教官数据已保存'; closeSeedInstructorEditor(); updateSection();
      } catch (error) {
        if (draft !== submitted || epoch !== seedInstructorStore.epoch) return;
        editorError = error.code || error.message || 'SEED_UNAVAILABLE'; syncEditor();
      }
    });
  }
  const saving = seedInstructorStore.status === 'saving';
  modal.querySelectorAll('input, textarea, button').forEach(control => { control.disabled = saving; });
  modal.querySelector('[type="submit"]').disabled = seedInstructorStore.status !== 'ready';
  modal.querySelector('[data-seed-save-label]').textContent = t(saving ? '正在保存…' : draft.action === 'delete' ? '删除' : '保存记录');
  const error = modal.querySelector('[data-seed-error]');
  error.hidden = !editorError; error.textContent = editorError ? errorText(editorError) : '';
  localize(modal);
  if (!modal.open) { modal.showModal(); modal.querySelector(draft.action === 'delete' ? '[data-seed-cancel]' : '[name="department"]').focus(); }
}

export function closeSeedInstructorEditor(page) {
  if (page === 'training') return;
  draft = null; editorError = '';
  if (typeof document === 'undefined') return;
  const modal = document.querySelector('#seed-editor');
  if (modal?.open) modal.close();
  else modal?.replaceChildren();
}
export function configureSeedInstructors(config) { closeSeedInstructorEditor(); message = ''; seedInstructorStore.configure(config); }
export function clearSeedInstructors() { closeSeedInstructorEditor(); message = ''; selectedSheet = 'bu3'; seedInstructorStore.clear(); }

function updateSection() {
  if (typeof document === 'undefined') return;
  const section = document.querySelector('[data-seed-instructors]');
  if (section) {
    section.outerHTML = renderSeedInstructors();
    const root = document.querySelector('[data-basic-module="training"]') || document;
    bindSeedInstructors(root); localize(root);
  }
  syncEditor();
}
seedInstructorStore.addEventListener('change', updateSection);
