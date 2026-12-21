import { activityPlan } from '../data/relations-plan-2027.js';
import { fetchActivityPlan, saveActivityStatus } from './api.js';
import { escapeHtml as e } from './utils.js';
import { t } from './i18n.js';
import { editActivityField } from './relations-plan-editor.js';

const initial = () => ({ statuses: null, counts: {}, photoCounts: {}, filter: '', query: '', busy: '', error: '' });
const plans = { relations:initial(), training:initial() };
export function clearActivityPlan(scope = 'relations') {
  plans[scope].dialog?.close();
  plans[scope] = initial();
}

function options(value) {
  return ['未落实', '已落实'].map((label, i) =>
    `<option value="${i}" ${String(i) === value ? 'selected' : ''}>${t(label)}</option>`).join('');
}

export function renderActivityPlan({scope = 'relations', actions = '', notices = ''} = {}) {
  const state = plans[scope];
  const training = scope === 'training';
  const heading = training ? 'training-plan-title' : 'activity-plan-title';
  return `<section class="panel activity-plan" aria-labelledby="${heading}">
    <header><i class="bi bi-calendar-week-fill" aria-hidden="true"></i>
      <div><h2 id="${heading}">${t(training ? '2027年培训规划' : '27年活动规划')}</h2>
      <small>${t(training ? '点击培训名称可编辑培训安排' : '员工关系与文化活动年度计划')}</small></div>
      ${actions}
    </header>
    ${notices}
    <div class="activity-filters">
      <span>${t('年度')} <strong>${t('2027年')}</strong></span>
      <label>${t('状态')} <select class="form-select" data-status-filter>
        <option value="">${t('全部')}</option>${options(state.filter)}
      </select></label>
      <form class="input-group" role="search">
        <input class="form-control" type="search" value="${e(state.query)}" aria-label="${t('活动名称')}" placeholder="${t('请输入活动名称关键词')}">
        <button class="btn btn-primary">${t('搜索')}</button>
      </form>
    </div>
    <output></output>
    <div class="activity-scroll" tabindex="0" role="region" aria-labelledby="${heading}">
      <table><thead><tr><th>${t('月份')}</th><th>${t('活动名称')}</th><th>${t('状态')}</th><th>${t('参加人数')}</th><th>${t('活动图片')}</th></tr></thead>
      <tbody></tbody></table>
    </div>
  </section>`;
}

function draw(s) {
  const { panel } = s;
  const statuses = s.writable ? s.statuses : null;
  const output = panel.querySelector('output');
  const keyword = s.query.trim().toLowerCase();
  const rows = s.rows.filter(row => row.name.toLowerCase().includes(keyword)
    && (!s.filter || String(Number(!!statuses?.[row.id])) === s.filter));
  output.textContent = s.error ? t(s.error) : s.busy ? t(s.busy) : `${rows.length} / ${s.rows.length}`;
  if (!statuses && s.error) output.innerHTML = `<button type="button" class="btn btn-link" data-retry>${t(s.error)}</button>`;
  panel.querySelector('tbody').innerHTML = rows.map(({ id, month, name, period }) => {
    const label = period ?? t('{month}月', { month });
    const title = s.scope === 'training' ? `<button type="button" class="training-title-edit" data-training-edit="${id}" ${s.writable ? '' : 'disabled'}>${e(name)} <i class="bi bi-pencil" aria-hidden="true"></i></button>` : e(name);
    const done = statuses?.[id] === true;
    const button = (field, title, value, icon) => statuses ? `<button type="button" class="btn btn-sm btn-outline-primary"
      data-field="${field}" data-id="${id}" aria-label="${e(label + ' ' + name + ' ' + t(title) + ' ' + value)}" ${s.busy ? 'disabled' : ''}>
      <i class="bi bi-${icon}" aria-hidden="true"></i> ${e(String(value))}</button>` : '—';
    return `<tr><td><span>${label}</span></td><th scope="row" data-source-content>${title}</th>
      <td>${statuses ? `<select data-activity="${id}" class="form-select ${done ? 'implemented' : 'pending'}"
        aria-label="${e(label + ' ' + name + ' ' + t('状态'))}" ${s.busy ? 'disabled' : ''}>
        ${options(done ? '1' : '0')}</select>` : '—'}</td>
      <td>${button('count','参加人数',s.counts[id] ?? t('添加人数'),s.counts[id] == null ? 'plus-lg' : 'pencil')}</td>
      <td>${button('photos','活动图片',s.photoCounts[id] || t('添加照片'),s.photoCounts[id] ? 'images' : 'plus-lg')}</td></tr>`;
  }).join('') || `<tr><td colspan="5">${t('未找到匹配的活动')}</td></tr>`;
}

async function load(s) {
  if (s.busy) return;
  s.busy = '正在加载…';
  s.error = '';
  draw(s);
  try {
    const {demoKey, storage} = s;
    const data = s.mode === 'demo' ? { statuses:JSON.parse(storage().getItem(demoKey) || '{}') } : await fetchActivityPlan(s.scope);
    s.statuses = data.statuses;
    s.counts = data.counts || {};
    s.photoCounts = data.photoCounts || {};
    if (s.mode === 'demo') {
      for (const {id} of s.rows) {
        s.counts[id] = JSON.parse(storage().getItem(demoKey + '.count.' + id) || 'null');
        s.photoCounts[id] = JSON.parse(storage().getItem(demoKey + '.photos.' + id) || '[]').length;
      }
    }
    if (!s.statuses) throw Error();
  } catch {
    s.statuses = null;
    s.error = '加载失败，点击重试';
  } finally {
    s.busy = '';
    draw(s);
  }
}

async function save(s, id, done) {
  if (s.busy || !s.statuses) return;
  s.busy = '正在保存…';
  s.error = '';
  const next = { ...s.statuses, [id]: done };
  draw(s);
  try {
    if (s.mode === 'demo') s.storage().setItem(s.demoKey, JSON.stringify(next));
    else {
      const result = await saveActivityStatus(id, done, s.scope);
      if (result.id !== id || result.done !== done) throw Error();
    }
    s.statuses = next;
  } catch {
    s.error = '保存失败，请重试。';
  } finally {
    s.busy = '';
    draw(s);
  }
}

export function bindActivityPlan(root, mode, {scope='relations',rows=activityPlan,storage=()=>globalThis.localStorage,writable=true} = {}) {
  const panel = root.querySelector('.activity-plan');
  if (!panel) return;
  if (plans[scope].mode !== mode) clearActivityPlan(scope);
  const s = plans[scope];
  Object.assign(s,{scope,rows,storage,writable,panel,mode,demoKey:`vnhr.demo.${scope}-plan.2027`});
  function filter() {
    s.query = panel.querySelector('input').value;
    s.filter = panel.querySelector('[data-status-filter]').value || '';
    draw(s);
    panel.querySelector('.activity-scroll').scrollTop = 0;
  }
  panel.querySelector('input').addEventListener('input', filter);
  panel.querySelector('form').addEventListener('submit', event => { event.preventDefault(); filter(); });
  panel.querySelector('[data-status-filter]').addEventListener('change', filter);
  panel.querySelector('tbody').addEventListener('change', ({ target }) => {
    if (target.dataset.activity) save(s, target.dataset.activity, target.value === '1');
  });
  panel.querySelector('tbody').addEventListener('click', event => {
    const button = event.target.closest('[data-field]');
    if (!button || !s.writable || s.busy || s.dialog?.open) return;
    const { id, field } = button.dataset;
    const row = s.rows.find(item => item.id === id);
    s.dialog = editActivityField(row, field, s.counts[id], s, value => {
      if (field === 'count') s.counts[id] = value;
      else s.photoCounts[id] = value.length;
      draw(s);
      s.panel.querySelector(`[data-field="${field}"][data-id="${id}"]`)?.focus({preventScroll:true});
    });
  });
  panel.addEventListener('click', event => { if (event.target.matches('[data-retry]')) load(s); });
  root.querySelector(scope === 'training' ? '[data-training-refresh]' : '[data-module-refresh]')?.addEventListener('click', () => load(s));
  if (!writable) { draw(s); return; }
  if (!s.statuses && !s.busy) return load(s);
  draw(s);
}
