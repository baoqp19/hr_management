import { staffingHistory, staffingGroups, staffingFields, staffingReferenceYear } from '../data/staffing-history.js';
import { staffingStore } from './staffing-store.js';
import { staffingRatio, previousStaffingMonth, localizationMetrics } from './staffing-model.js';
import { mountStaffingMotion, resetStaffingMotion } from './staffing-motion.js';
import { t, getLocale, localize } from './i18n.js';
import { escapeHtml as e, icon, iconBadge, number, today } from './utils.js';

let selectedId = '';
let historyExpanded = false;
let draft = null;
let message = '';
let mode;
let editorLocale;
let returnFocusSelector;
const fieldLabels = { cnBudget: '中干编制', cnAssigned: '中干派驻', cnTravel: '中干出差', vnBudget: '越干编制', vnActive: '越干在职' };
const emptyGroups = () => Object.fromEntries(staffingGroups.map(group => [group.id, Object.fromEntries(staffingFields.map(field => [field, null]))]));
const december = () => ({ id: `month-${staffingReferenceYear}-12-01`, type: 'month', startDate: `${staffingReferenceYear}-12-01`, revision: null, groups: emptyGroups() });
const allPeriods = () => {
  const months = new Map(staffingHistory.map(period => {
    const startDate = `${staffingReferenceYear}-${String(period.month).padStart(2, '0')}-01`;
    const month = { ...period, id: `month-${startDate}`, type: 'month', startDate, revision: null };
    return [month.id, month];
  }));
  const blank = december();
  months.set(blank.id, blank);
  for (const period of staffingStore.periods) months.set(period.id, period);
  return [...months.values()].sort((a, b) => a.startDate.localeCompare(b.startDate));
};
function selectedPeriod() {
  const periods = allPeriods();
  return periods.find(period => period.id === selectedId)
    || periods.filter(period => Object.values(period.groups).some(row => staffingFields.some(field => row[field] !== null))).at(-1);
}
export function staffingPeriodLabel(period) {
  if(period.type==='week')return `${t('周')} · ${period.startDate}`;
  if (period.type === 'reference') return new Intl.DateTimeFormat(getLocale(), { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, period.month - 1, 1)));
  return new Intl.DateTimeFormat(getLocale(), { year: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${period.startDate}T12:00:00Z`));
}

const ratioText = value => value === null ? '—' : `1:${new Intl.NumberFormat(getLocale(), {minimumFractionDigits:2, maximumFractionDigits:2}).format(value)}`;
function rateCards(period) {
  const periods = allPeriods();
  const previous = previousStaffingMonth(periods, period);
  const overall = localizationMetrics(period.groups.overall);
  const before = localizationMetrics(previous?.groups.overall);
  const metrics = [
    ['ratio','VNLK本土化','globe2'], ['cnTotal','中干（派驻+出差）','people-fill'],
    ['cnAssigned','派驻','briefcase-fill'], ['cnTravel','出差','airplane-fill'], ['vnActive','越干在职','people-fill']
  ];
  const summary = metrics.map(([key,label,symbol]) => {
    const ratio = key === 'ratio';
    const value = ratio ? ratioText(staffingRatio(period.groups.overall)) : number(overall[key]);
    const diff = overall[key] != null && before[key] != null ? overall[key]-before[key] : null;
    const change = diff === null ? '—' : `<span class="metric-change ${diff>0?'is-up':diff<0?'is-down':'is-flat'}">${diff>0?'+':''}${number(diff)}</span>`;
    const comparison = ratio ? ratioText(staffingRatio(previous?.groups.overall)) : change;
    return `<article class="panel localization-kpi">${iconBadge(symbol)}<b>${t(label)}</b>
      <div><strong>${value}</strong><small>${t(ratio?'上月':'较上月')} ${comparison}</small></div></article>`;
  }).join('');
  const months = [-2,-1,0].map(offset => {
    const date = new Date(period.startDate+'T00:00:00Z');
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth()+offset);
    const entry = offset ? periods.find(item=>item.type==='month' && item.startDate===date.toISOString().slice(0,10)) : period;
    return {entry, label:!offset && period.type==='week' ? t('本期') : t('{month}月',{month:date.getUTCMonth()+1})};
  });
  const cards = staffingGroups.filter(group=>group.id!=='overall').map(({id,name}) => {
    const series = [['cnAssigned','中方'],['vnActive','越方']];
    const max = Math.max(1,...months.flatMap(({entry})=>series.map(([key])=>entry?.groups[id]?.[key]??0)));
    const columns = months.map(({entry,label},index) => {
      const bars = series.map(([key,title]) => {
        const value = entry?.groups[id]?.[key] ?? null;
        return `<div class="localization-bar-slot"><span><span class="visually-hidden">${t(title)} </span>${number(value)}</span>
          <div class="localization-bar ${['earlier','previous','current'][index]} ${key}" style="height:${(value??0)/max*90}px"></div></div>`;
      }).join('');
      return `<div class="localization-column"><div class="localization-bars">${bars}</div>${label}</div>`;
    }).join('');
    const ratio = entry => ratioText(staffingRatio(localizationMetrics(entry?.groups[id])));
    return `<article class="panel staffing-rate-card localization-card">
      <div class="staffing-rate-heading">${iconBadge('stack')}<h3 data-source-content>${e(name)}</h3><small>${e(staffingPeriodLabel(period))}</small></div>
      <div class="localization-ratio">${t('中越比')} <strong>${ratio(period)}</strong><small>${t('上月')} ${ratio(previous)}</small></div>
      <div class="localization-chart">${columns}<div class="localization-legend"><span>${t('中方')}</span><span>${t('越方')}</span></div></div>
      ${previous?'':`<p class="localization-missing">${t('暂无上月数据')}</p>`}</article>`;
  }).join('');
  return `<div class="localization-summary">${summary}</div><div class="staffing-rate-grid">${cards}</div>`;
}
function historyTable(periods, currentId) {
  const cell = (period, group, field) => `<td class="${period.id === currentId ? 'is-current' : ''}">${number(period.groups[group.id]?.[field])}</td>`;
  const values = (group, field) => periods.map(period => cell(period, group, field)).join('');
  const metric = label => `<th colspan="2" scope="row">${t(label)}</th>`;
  return `<div class="table-responsive staffing-table-wrap"><table class="table staffing-table"><caption class="visually-hidden">${t('中越人员编制明细')}</caption><thead><tr><th scope="col">BU</th><th scope="col">${t('中越')}</th><th colspan="2" scope="colgroup">${t('详情')}</th>${periods.map(period => `<th scope="col" class="${period.id === currentId ? 'is-current' : ''}">${e(staffingPeriodLabel(period))}</th>`).join('')}</tr></thead><tbody>${staffingGroups.map(group => `
    <tr class="staffing-group-start"><th rowspan="6" scope="rowgroup" class="staffing-bu"><span data-source-content>${e(group.name)}</span></th><th rowspan="3" scope="rowgroup">${t('中干')}</th>${metric('编制')}${values(group, 'cnBudget')}</tr>
    <tr><th rowspan="2" scope="rowgroup">${t('在职')}</th><th scope="row">${t('派驻')}</th>${values(group, 'cnAssigned')}</tr>
    <tr><th scope="row">${t('出差')}</th>${values(group, 'cnTravel')}</tr>
    <tr><th rowspan="2" scope="rowgroup">${t('越干')}</th>${metric('编制')}${values(group, 'vnBudget')}</tr>
    <tr>${metric('在职')}${values(group, 'vnActive')}</tr>
    <tr class="staffing-ratio"><th colspan="3" scope="row">${t('中越比')} <small>(${t('目标')} 1:${group.target})</small></th>${periods.map(period => {
      const ratio = staffingRatio(period.groups[group.id]);
      return `<td class="${period.id === currentId ? 'is-current' : ''}">${ratio === null ? '—' : `1:${new Intl.NumberFormat(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ratio)}`}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function editor() {
  if (!draft) return '';
  const saving = staffingStore.status === 'saving';
  const editing = Boolean(draft.isEditing || draft.revision);
  return `<form class="staffing-editor" data-staffing-form>
    <div class="staffing-editor-heading"><h2 id="staffing-editor-title">${iconBadge('calendar-plus')}${t(editing ? '修改本期数据' : '新增一期数据')}</h2><button type="button" class="btn-close" data-staffing-cancel aria-label="${e(t('关闭'))}" ${saving ? 'disabled' : ''}></button></div>
    <div class="staffing-editor-body"><div class="staffing-period-fields"><label>${t('统计周期')}<input class="form-control" type="${draft.type==='week'?'date':'month'}" name="periodDate" min="${draft.type==='week'?'2000-01-01':'2000-01'}" max="${draft.type==='week'?'2099-12-31':'2099-12'}" value="${e(draft.type==='week'?draft.startDate:draft.startDate.slice(0,7))}" required ${editing || saving ? 'disabled' : ''}></label></div>
    <p class="form-hint">${t('空白表示未提供；0 表示实际为零。')}</p>
    <div class="auth-feedback error staffing-editor-error" role="alert" ${staffingStore.error ? '' : 'hidden'}>${staffingStore.error ? errorText() : ''}</div>
    <div class="staffing-entry-grid">${staffingGroups.map(group => `<fieldset><legend data-source-content>${e(group.name)}</legend>${staffingFields.map(field => `<label>${t(fieldLabels[field])}<input class="form-control" type="number" inputmode="numeric" min="0" max="1000000" step="1" name="${group.id}.${field}" value="${draft.groups[group.id]?.[field] ?? ''}" ${saving ? 'disabled' : ''}></label>`).join('')}</fieldset>`).join('')}</div></div>
    <div class="staffing-editor-footer"><p>${t('总表单独录入，历史数据不自动改写。')}</p><div><button type="button" class="btn btn-light" data-staffing-cancel ${saving ? 'disabled' : ''}>${t('取消')}</button><button type="submit" class="btn btn-primary" ${staffingStore.status !== 'ready' ? 'disabled' : ''}>${icon('check2-circle')}<span data-staffing-save-label>${t(saving ? '正在保存…' : '保存本期数据')}</span></button></div></div>
  </form>`;
}

function editorDialog() {
  let modal = document.querySelector('#staffing-modal');
  if (modal) return modal;
  modal = document.createElement('dialog');
  modal.id = 'staffing-modal';
  modal.className = 'staffing-modal';
  modal.setAttribute('aria-labelledby', 'staffing-editor-title');
  modal.addEventListener('cancel', event => { if (staffingStore.status === 'saving') event.preventDefault(); });
  modal.addEventListener('close', () => {
    if (modal.open) return;
    draft = null;
    modal.replaceChildren();
    updateSection();
    if (returnFocusSelector) document.querySelector(returnFocusSelector)?.focus();
  });
  document.body.append(modal);
  return modal;
}

export function closeStaffingEditor() {
  draft = null;
  if (typeof document === 'undefined') return;
  const modal = document.querySelector('#staffing-modal');
  if (modal?.open) modal.close();
  else modal?.replaceChildren();
}

function syncEditorDialog() {
  if (!draft) { closeStaffingEditor(); return; }
  const modal = editorDialog();
  if (!modal.querySelector('[data-staffing-form]') || editorLocale !== getLocale()) {
    const activeName = modal.contains(document.activeElement) ? document.activeElement.name : '';
    modal.innerHTML = editor();
    editorLocale = getLocale();
    bindEditorForm(modal);
    if (activeName) modal.querySelector(`[name="${activeName}"]`)?.focus();
  }
  const saving = staffingStore.status === 'saving';
  modal.querySelectorAll('input[type="number"], [data-staffing-cancel]').forEach(element => { element.disabled = saving; });
  modal.querySelector('[name="periodDate"]').disabled = saving || Boolean(draft.isEditing || draft.revision);
  modal.querySelector('[type="submit"]').disabled = staffingStore.status !== 'ready';
  modal.querySelector('[data-staffing-save-label]').textContent = t(saving ? '正在保存…' : '保存本期数据');
  const feedback = modal.querySelector('.staffing-editor-error');
  feedback.hidden = !staffingStore.error;
  feedback.textContent = staffingStore.error ? errorText() : '';
  localize(modal);
  if (!modal.open) {
    modal.showModal();
    modal.querySelector(draft.isEditing ? 'input[type="number"]' : '[name="periodDate"]')?.focus();
  }
}

function errorText() {
  if (staffingStore.error === 'INVALID_STAFFING') return t('请至少录入一个有效整数，空白可保留。');
  if (staffingStore.error === 'STAFFING_CONFLICT') return t('本期数据已被修改，请刷新后重新打开编辑。');
  if (staffingStore.error === 'SIGN_IN_REQUIRED' || staffingStore.error === 'INVALID_SESSION') return t('会话无效，请重新输入密码');
  return t('暂时无法读取或保存手动数据，请重试。');
}

function historyPanel(period) {
  return `<section class="panel"><div class="panel-head">
    <h2>${iconBadge('table')}${t('中越人员编制明细')}</h2>
    <div class="staffing-actions">
      <button class="btn btn-light" data-staffing-history-toggle aria-expanded="${historyExpanded}" aria-controls="staffing-history-detail">${icon(historyExpanded ? 'chevron-up' : 'chevron-down')}${t(historyExpanded ? '收起明细' : '展开明细')}</button>
      <button class="btn btn-primary staffing-edit-button" data-staffing-edit ${staffingStore.status !== 'ready' ? 'disabled' : ''}>${icon('pencil-square')}${t('修改本期数据')}</button>
    </div>
  </div><div id="staffing-history-detail" ${historyExpanded ? '' : 'hidden'}>
    ${historyTable(allPeriods(),period.id)}
    <p class="data-caption">${t(staffingStore.mode === 'demo' ? '演示模式：手动数据仅保存在此浏览器。' : '手动数据共享保存，不修改 Google Sheets。')}${staffingStore.status === 'loading' ? ` · ${t('正在加载…')}` : ''}</p>
  </div></section>`;
}

export function renderStaffing() {
  const period = selectedPeriod();
  const busy = ['loading', 'saving'].includes(staffingStore.status);
  return `<section id="staffing-section" class="staffing-section" aria-labelledby="staffing-title"><div class="section-heading staffing-section-heading"><div><h2 id="staffing-title">${iconBadge('people-fill')}${t('本土化')}</h2><p>${t('中越人员及上月对比')}</p></div><div class="staffing-actions"><label><span class="visually-hidden">${t('统计周期')}</span><select class="form-select" data-staffing-period>${allPeriods().map(item => `<option value="${e(item.id)}" ${item.id === period.id ? 'selected' : ''}>${e(staffingPeriodLabel(item))}</option>`).join('')}</select></label><button class="btn btn-light" data-staffing-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-staffing-new ${staffingStore.status !== 'ready' ? 'disabled' : ''}>${icon('plus-lg')}${t('新增一期数据')}</button></div></div>${rateCards(period)}${staffingStore.error ? `<div class="auth-feedback error" role="alert">${errorText()}</div>` : ''}${message ? `<div class="auth-feedback success" role="status">${e(message)}</div>` : ''}${historyPanel(period)}</section>`;
}

function updateSection() {
  const root = document.querySelector('#staffing-section');
  if (!root) return;
  root.outerHTML = renderStaffing();
  bindStaffing();
  localize(document.querySelector('#staffing-section'));
}

function newDraft() {
  const date=new Date(`${today()}T12:00:00Z`);
  date.setUTCDate(1);
  while(staffingStore.periods.some(period=>period.id===`month-${date.toISOString().slice(0,10)}`))date.setUTCMonth(date.getUTCMonth()+1);
  return {type:'month',startDate:date.toISOString().slice(0,10),revision:null,groups:emptyGroups()};
}

export function configureStaffing(config) {
  resetStaffingMotion();
  mode = config.mode; selectedId = ''; historyExpanded = false; draft = null; message = '';
  closeStaffingEditor();
  staffingStore.configure(config);
}

export function clearStaffing() { resetStaffingMotion(); selectedId = ''; historyExpanded = false; draft = null; message = ''; closeStaffingEditor(); staffingStore.clear(); }
staffingStore.addEventListener('change', updateSection);

export function bindStaffing() {
  const root = document.querySelector('#staffing-section');
  if (!root || !mode) return;
  root.querySelector('[data-staffing-history-toggle]').addEventListener('click', () => {
    historyExpanded = !historyExpanded;
    updateSection();
    document.querySelector('[data-staffing-history-toggle]')?.focus?.({preventScroll:true});
  });
  root.querySelector('[data-staffing-period]').addEventListener('change', event => { selectedId = event.target.value; message = ''; updateSection(); });
  root.querySelector('[data-staffing-refresh]').addEventListener('click', () => staffingStore.load({ refresh: true }));
  root.querySelector('[data-staffing-new]').addEventListener('click', () => { draft = newDraft(); message = ''; returnFocusSelector = '[data-staffing-new]'; syncEditorDialog(); });
  root.querySelector('[data-staffing-edit]').addEventListener('click', () => { draft = { ...structuredClone(selectedPeriod()), isEditing: true }; message = ''; returnFocusSelector = '[data-staffing-edit]'; syncEditorDialog(); });
  syncEditorDialog();
  mountStaffingMotion(root);
  if (staffingStore.status === 'idle') staffingStore.load();
}

function bindEditorForm(modal) {
  modal.querySelectorAll('[data-staffing-cancel]').forEach(button => button.addEventListener('click', () => { if (staffingStore.status !== 'saving') closeStaffingEditor(); }));
  const form = modal.querySelector('[data-staffing-form]');
  form.addEventListener('input', event => {
    const [group, field] = event.target.name.split('.');
    if (draft.groups[group] && staffingFields.includes(field)) draft.groups[group][field] = event.target.value === '' ? null : Number(event.target.value);
    if (event.target.name === 'periodDate') draft.startDate = draft.type==='week'?event.target.value:`${event.target.value}-01`;
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (staffingStore.status === 'saving') return;
    const generation = staffingStore.epoch;
    const submittedDraft = draft;
    try {
      const saved = await staffingStore.save({ ...draft, id: `${draft.type}-${draft.startDate}` });
      if (!saved || generation !== staffingStore.epoch || draft !== submittedDraft) return;
      selectedId = saved.id; draft = null; message = t('已保存本期数据'); updateSection();
    } catch {
      if (generation !== staffingStore.epoch || draft !== submittedDraft) return;
      if (!staffingStore.error) staffingStore.error = 'INVALID_STAFFING';
      updateSection();
    }
  });
}
