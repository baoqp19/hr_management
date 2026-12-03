import { labels } from './i18n.js';
import { escapeHtml as e, icon, iconBadge, timeLabel, heading, number, percent, dateLabel, empty } from './utils.js';
import { filterRecords, sourceSummary } from './recruitment-data.js';
const filters = { dl: { group: '', from: '', to: '' }, idl: { group: '', from: '', to: '' } };
export const recruitmentFilters = module => ({ ...filters[module] });
export function recruitmentContext(module, sync) {
  const state = sync.get(module);
  return { state, records: filterRecords(state.data?.records, filters[module]), summary: sourceSummary(filterRecords(state.data?.records, filters[module])) };
}
export function syncLabel(module, sync) {
  const state = sync.get(module);
  const title = sync.mode === 'demo' && state.status === 'success' ? '示例数据已加载' : labels.sync[state.status];
  return `<span class="sync-line ${state.status}" data-sync-label="${module}">${icon(state.status === 'loading' ? 'arrow-repeat' : ['success'].includes(state.status) ? 'check-circle' : state.status === 'auth' ? 'lock' : 'exclamation-circle')}${title}</span>`;
}
export function recruitmentHeading(module, sync) {
  const state = sync.get(module);
  return heading(`${module.toUpperCase()} 招募`, module === 'dl' ? '直接员工招募 · 编制、在职与每日招聘动态' : '间接员工招募 · 各业务单元招聘进度', `<button class="btn btn-light ${state.status === 'loading' ? 'spin' : ''}" data-refresh="${module}" ${state.status === 'loading' ? 'disabled' : ''}>${icon('arrow-repeat')}刷新数据</button>`) + `<div class="mode-strip ${sync.mode === 'live' ? 'live' : ''}"><span>${icon(sync.mode === 'demo' ? 'info-circle' : 'shield-check')}${sync.mode === 'demo' ? '示例数据预览 · 尚未连接 Google Sheets，以下数值仅用于界面演示。' : sync.mode === 'live' ? `Google Sheets · 只读数据源，每 ${Math.round(sync.interval / 1000)} 秒自动同步；不向源表写入数据。` : '无法确认服务器数据模式，招聘数据暂不可用。'}</span><button data-action="settings">数据连接</button></div><div class="d-flex justify-content-between align-items-center mb-3 gap-2">${syncLabel(module, sync)}<span class="sync-meta mb-0">${sync.mode === 'demo' ? '示例加载时间' : '上次成功同步'}：${timeLabel(state.data?.syncedAt)}</span></div>${state.error ? `<div class="mode-strip error"><span><span>${e(labels.errors[state.error] || '暂时无法同步')}</span>${state.data ? '。保留上次成功数据，数据可能已过期。' : '。暂无可用数据。'}</span><button data-action="settings">查看连接</button></div>` : ''}`;
}
export function filterBar(module, sync) {
  const groups = [...new Set(sync.get(module).data?.records.map(row => row.group) || [])];
  const filter = filters[module];
  return `<section class="panel mb-4"><div class="filters"><div class="date-filter"><span>${icon('calendar3')} 日期</span><input type="date" class="form-control" data-recruit-filter="from" aria-label="起始日期" value="${e(filter.from)}"><span>至</span><input type="date" class="form-control" data-recruit-filter="to" aria-label="结束日期" value="${e(filter.to)}"></div><select class="form-select" data-recruit-filter="group" aria-label="业务组别"><option value="">全部组别</option>${groups.map(group => `<option data-source-content value="${e(group)}" ${filter.group === group ? 'selected' : ''}>${e(group)}</option>`).join('')}</select><button class="filter-reset" id="reset-recruit-filters">重置筛选</button></div></section>`;
}
export function bindRecruitmentFilters(module, render) {
  document.querySelectorAll('[data-recruit-filter]').forEach(input => input.addEventListener('change', () => {
    filters[module][input.dataset.recruitFilter] = input.value;
    render();
  }));
  document.querySelector('#reset-recruit-filters')?.addEventListener('click', () => { filters[module] = { group: '', from: '', to: '' }; render(); });
}
export function chartPanel(id, title, subtitle, legend = '') {
  const symbol = id.endsWith('daily') ? 'graph-up-arrow' : id.endsWith('weekly') ? 'calendar-week' : 'bar-chart-line';
  return `<section class="panel"><div class="panel-head"><div><h2>${iconBadge(symbol)}${title}</h2><p>${subtitle}</p></div>${legend}</div><div class="panel-body"><div class="chart-box" data-chart-box="${id}"><canvas id="${id}" role="img" aria-label="${e(title)}"></canvas></div></div></section>`;
}
export function chartEmpty(id, hasData) {
  if (!hasData) { const box = document.querySelector(`[data-chart-box="${id}"]`); if (box) box.innerHTML = empty('当前筛选下没有源数据'); }
}
export function recruitmentTable(records, fields) {
  return `<section class="panel"><div class="panel-head"><h2>数据明细</h2><span class="tag grey">源表提供的数值</span></div><div class="table-responsive mt-3"><table class="table"><caption class="visually-hidden">招聘数据明细</caption><thead><tr><th scope="col">组别</th><th scope="col">日期</th><th scope="col">数据类型</th>${fields.map(field => `<th scope="col">${labels.metrics[field]}</th>`).join('')}</tr></thead><tbody>${records.length ? records.map(row => `<tr class="${row.isTotal ? 'summary-row' : ''}"><td data-source-content>${e(row.group)}</td><td>${dateLabel(row.date)}</td><td>${{ snapshot: '汇总快照', daily: '每日数据', weekly: '每周数据' }[row.rowType]}</td>${fields.map(field => `<td>${field === 'achievement' ? percent(row[field]) : number(row[field])}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${fields.length + 3}" class="text-center py-5 text-secondary">暂无数据</td></tr>`}</tbody></table></div><p class="data-caption">“—” 表示源数据缺失或无效。合计优先使用源表汇总行，不重复累加；指标公式待源表确认。</p></section>`;
}
export function idlDetailTable(records) {
  const columns = [['group', 'BU'], ['department', '部门'], ['section', '课别'], ['position', '岗位'], ['grade', '职级'], ['demand', '招募需求'], ['processing', '流程中'], ['hired', '已入职'], ['pending', '待招募'], ['achievement', '招募达成率'], ['requisition', '增补单号'], ['startDate', '开始日期']];
  const numeric = new Set(['demand', 'processing', 'hired', 'pending']);
  return `<section class="panel"><div class="panel-head"><h2>数据明细</h2><span class="tag grey">源表提供的数值</span></div><div class="table-responsive mt-3"><table class="table"><caption class="visually-hidden">招聘数据明细</caption><thead><tr>${columns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${records.length ? records.map(row => `<tr class="${row.isTotal || row.isSubtotal ? 'summary-row' : ''}">${columns.map(([field]) => {
    if (field === 'group' && (row.isTotal || row.isSubtotal)) return `<td><span data-source-content>${e(row.group)}</span> · <span>${row.isTotal ? '合计' : '小计'}</span></td>`;
    return `<td${!numeric.has(field) && !['achievement', 'startDate'].includes(field) ? ' data-source-content' : ''}>${numeric.has(field) ? number(row[field]) : field === 'achievement' ? percent(row[field]) : field === 'startDate' ? dateLabel(row[field]) : e(row[field] || '—')}</td>`;
  }).join('')}</tr>`).join('') : `<tr><td colspan="12" class="text-center py-5 text-secondary">暂无数据</td></tr>`}</tbody></table></div><p class="data-caption">汇总使用源表小计与合计，不重复累加明细；日期筛选使用开始日期。</p></section>`;
}
export function mappingNotice(module, sync) {
  const warnings = sync.get(module).data?.warnings || [];
  return warnings.length ? `<div class="info-note mb-3">${icon('info-circle')} 数据映射提示：${warnings.length} 类字段缺失或格式问题。未提供的指标显示为“—”，请核对服务端列映射。</div>` : '';
}
export const legend = (first, second) => `<div class="chart-legend"><span><b class="legend-dot"></b>${first}</span><span><b class="legend-dot green"></b>${second}</span></div>`;
