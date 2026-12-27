import { labels, t } from './i18n.js';
import { escapeHtml as e, icon, iconBadge, timeLabel, today, heading, number, percent, dateLabel, empty } from './utils.js';
import { filterRecords, sourceSummary } from './recruitment-data.js';
import { idlMonthContext, recruitmentMonthEnd } from './idl-recruitment-data.js';
const filters = { dl: { group: '', from: '', to: '', week: '' }, idl: { group: '', from: '', to: '', month: '' } };
export const recruitmentFilters = module => ({ ...filters[module] });
export function recruitmentContext(module, sync) {
  const state = sync.get(module);
  const monthly = module === 'idl' && idlMonthContext(state.data, filters.idl);
  if (monthly) return { state, ...monthly };
  return { state, records: filterRecords(state.data?.records, filters[module]), summary: sourceSummary(filterRecords(state.data?.records, filters[module])) };
}
export function syncLabel(module, sync) {
  const state = sync.get(module);
  const title = sync.mode === 'demo' && state.status === 'success' ? '示例数据已加载' : labels.sync[state.status];
  return `<span class="sync-line ${state.status}" data-sync-label="${module}">${icon(state.status === 'loading' ? 'arrow-repeat' : ['success'].includes(state.status) ? 'check-circle' : state.status === 'auth' ? 'lock' : 'exclamation-circle')}${title}</span>`;
}
export function recruitmentHeading(module, sync, {compact = false, controls = ''} = {}) {
  const state = sync.get(module);
  if (compact) return heading(`${module.toUpperCase()} 招募`, '', `<button class="btn btn-light ${state.status === 'loading' ? 'spin' : ''}" data-refresh="${module}" ${state.status === 'loading' ? 'disabled' : ''}>${icon('arrow-repeat')}<span>${t('刷新数据')}</span></button>` + controls) + (state.error ? `<div class="mode-strip error"><span><span>${e(labels.errors[state.error] || '暂时无法同步')}</span>${state.data ? '。保留上次成功数据，数据可能已过期。' : '。暂无可用数据。'}</span><button data-action="settings">查看连接</button></div>` : '');
  return heading(`${module.toUpperCase()} 招募`, module === 'dl' ? '直接员工招募 · 编制、在职与每日招聘动态' : '间接员工招募 · 各业务单元招聘进度', `<button class="btn btn-light ${state.status === 'loading' ? 'spin' : ''}" data-refresh="${module}" ${state.status === 'loading' ? 'disabled' : ''}>${icon('arrow-repeat')}刷新数据</button>`) + `<div class="mode-strip ${sync.mode === 'live' ? 'live' : ''}"><span>${icon(sync.mode === 'demo' ? 'info-circle' : 'shield-check')}${sync.mode === 'demo' ? '示例数据预览 · 尚未连接 Google Sheets，以下数值仅用于界面演示。' : sync.mode === 'live' ? `Google Sheets · 只读数据源，每 ${Math.round(sync.interval / 1000)} 秒自动同步；不向源表写入数据。` : '无法确认服务器数据模式，招聘数据暂不可用。'}</span><button data-action="settings">数据连接</button></div><div class="d-flex justify-content-between align-items-center mb-3 gap-2">${syncLabel(module, sync)}<span class="sync-meta mb-0">${sync.mode === 'demo' ? '示例加载时间' : '上次成功同步'}：${timeLabel(state.data?.syncedAt)}</span></div>${state.error ? `<div class="mode-strip error"><span><span>${e(labels.errors[state.error] || '暂时无法同步')}</span>${state.data ? '。保留上次成功数据，数据可能已过期。' : '。暂无可用数据。'}</span><button data-action="settings">查看连接</button></div>` : ''}`;
}
export function filterBar(module, sync) {
  const groups = [...new Set(sync.get(module).data?.records.map(row => row.group) || [])];
  const filter = filters[module];
  if (module === 'idl') {
    const context = recruitmentContext(module, sync);
    const scope = context.cutoff
      ? `${t('截至 {date}', { date: dateLabel(context.cutoff) })} · ${t(context.cumulative ? '按需求开始日期累计；已入职、待招募为当前值。达成率 = 已入职 ÷ 招募需求。' : '显示该月底前最新的源表快照。')}`
      : t('全部需求 · 源表当前数据');
    const undated = context.undated ? `<span role="status">${t('{count} 项需求无有效开始日期，未计入本月累计。', { count: number(context.undated) })}</span>` : '';
    return `<div class="idl-month-filter" role="group" aria-label="${t('筛选')}">
      <details class="idl-filter-control" name="idl-filters"><summary class="idl-filter-icon ${filter.month?'is-active':''}" title="${t('截至月份')}" aria-label="${t('截至月份')}">${icon('calendar3')}</summary><div class="idl-filter-popover"><label>${t('截至月份')}<input type="month" class="form-control" data-recruit-filter="month" aria-label="截至月份" value="${e(filter.month)}" min="1900-01" max="2100-12"></label></div></details>
      <details class="idl-filter-control" name="idl-filters"><summary class="idl-filter-icon ${filter.group?'is-active':''}" title="${t('业务组别')}" aria-label="${t('业务组别')}">${icon('people')}</summary><div class="idl-filter-popover"><label>${t('业务组别')}<select class="form-select" data-recruit-filter="group" aria-label="业务组别"><option value="">全部组别</option>${groups.filter(group => !sync.get(module).data?.records.some(row => row.group === group && row.isTotal)).map(group => `<option data-source-content value="${e(group)}" ${filter.group === group ? 'selected' : ''}>${e(group)}</option>`).join('')}</select></label></div></details>
      <button type="button" class="idl-filter-icon" id="reset-recruit-filters" title="${t('重置筛选')}" aria-label="${t('重置筛选')}">${icon('arrow-counterclockwise')}</button>
      <details class="idl-filter-control" name="idl-filters"><summary class="idl-filter-icon ${context.undated?'has-warning':''}" title="${e(scope)}" aria-label="${t('数据说明')}">${icon('info-circle')}</summary><div class="idl-filter-popover idl-filter-info"><p class="idl-month-note">${scope} ${undated}</p></div></details>
    </div>`;
  }
  return `<section class="panel mb-4"><div class="filters"><div class="date-filter"><span>${icon('calendar3')} 日期</span><input type="date" class="form-control" data-recruit-filter="from" aria-label="起始日期" value="${e(filter.from)}"><span>至</span><input type="date" class="form-control" data-recruit-filter="to" aria-label="结束日期" value="${e(filter.to)}"></div><select class="form-select" data-recruit-filter="group" aria-label="业务组别"><option value="">全部组别</option>${groups.map(group => `<option data-source-content value="${e(group)}" ${filter.group === group ? 'selected' : ''}>${e(group)}</option>`).join('')}</select><button class="filter-reset" id="reset-recruit-filters">重置筛选</button></div></section>`;
}
export function bindRecruitmentFilters(module, render) {
  document.querySelectorAll('[data-recruit-filter]').forEach(input => input.addEventListener('change', () => {
    if (input.dataset.recruitFilter === 'month' && input.value && !recruitmentMonthEnd(input.value)) return;
    filters[module][input.dataset.recruitFilter] = input.value;
    render();
  }));
  document.querySelector('#reset-recruit-filters')?.addEventListener('click', () => { filters[module] = { group: '', from: '', to: '', ...(module === 'dl' ? { week: '' } : { month: '' }) }; render(); });
}
export function chartPanel(id, title, subtitle, legend = '') {
  const symbol = id.endsWith('daily') ? 'graph-up-arrow' : id.endsWith('weekly') ? 'calendar-week' : 'bar-chart-line';
  return `<section class="panel metric-plot"><div class="panel-head"><div><h2>${iconBadge(symbol)}${title}</h2><p>${subtitle}</p></div>${legend}</div><div class="panel-body"><div class="chart-box" data-chart-box="${id}"><canvas id="${id}" role="img" aria-label="${e(title)}"></canvas></div></div></section>`;
}
export function chartEmpty(id, hasData) {
  if (!hasData) { const box = document.querySelector(`[data-chart-box="${id}"]`); if (box) box.innerHTML = empty('当前筛选下没有源数据'); }
}
const tableSymbols = { group:'buildings', date:'calendar3', rowType:'layers', department:'diagram-3', section:'grid', position:'person-badge', grade:'award', budget:'diagram-3', active:'people', demand:'person-plus', processing:'hourglass-split', hired:'person-check', pending:'people', achievement:'bullseye', requisition:'file-earmark-text', startDate:'calendar3', newHires:'person-plus' };
const tableHead = () => `<div class="panel-head"><h2>${iconBadge('table')}数据明细</h2><span class="recruitment-source-badge">${icon('shield-check')}<span>源表提供的数值</span></span></div>`;
const tableColumn = (field, label) => `<th scope="col" class="recruitment-column-${field}"><span class="recruitment-column-label">${icon(tableSymbols[field] || 'hash')}<span>${e(label)}</span></span></th>`;
function tableValue(field, value) {
  const provided = typeof value === 'number' && Number.isFinite(value);
  if (field === 'achievement' && provided) {
    const width = Math.max(0, Math.min(100, value * 100));
    return `<div class="recruitment-achievement"><strong data-text-tone="${recruitmentTone(field,value)}">${percent(value)}</strong><span class="recruitment-achievement-track" aria-hidden="true"><span style="width:${width}%"></span></span></div>`;
  }
  return `<span class="recruitment-metric ${provided ? `metric-${field}` : 'is-missing'}">${field === 'achievement' ? percent(value) : number(value)}</span>`;
}
export function recruitmentTable(records, fields) {
  return `<section class="panel recruitment-data-panel">${tableHead()}<div class="table-responsive recruitment-detail-scroll"><table class="table recruitment-detail-table"><caption class="visually-hidden">招聘数据明细</caption><thead><tr>${tableColumn('group', '组别')}${tableColumn('date', '日期')}${tableColumn('rowType', '数据类型')}${fields.map(field => tableColumn(field, labels.metrics[field])).join('')}</tr></thead><tbody>${records.length ? records.map(row => `<tr class="${row.isTotal ? 'summary-row' : ''}"><td data-source-content><span class="recruitment-group-badge">${e(row.group)}</span></td><td class="date-cell">${dateLabel(row.date)}</td><td>${{ snapshot: '汇总快照', daily: '每日数据', weekly: '每周数据' }[row.rowType]}</td>${fields.map(field => `<td class="recruitment-number-cell">${tableValue(field, row[field])}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${fields.length + 3}" class="text-center py-5 text-secondary">暂无数据</td></tr>`}</tbody></table></div><p class="data-caption">“—” 表示源数据缺失或无效。合计优先使用源表汇总行，不重复累加；指标公式待源表确认。</p></section>`;
}
export function idlDetailTable(records) {
  const columns = [['group', 'BU'], ['department', '部门'], ['section', '课别'], ['position', '岗位'], ['grade', '职级'], ['demand', '招募需求'], ['processing', '流程中'], ['hired', '已入职'], ['pending', '待招募'], ['achievement', '招募达成率'], ['requisition', '增补单号'], ['startDate', '开始日期']];
  const numeric = new Set(['demand', 'processing', 'hired', 'pending']);
  return `<section class="panel recruitment-data-panel">${tableHead()}<div class="table-responsive recruitment-detail-scroll"><table class="table recruitment-detail-table idl-detail-table"><caption class="visually-hidden">招聘数据明细</caption><thead><tr>${columns.map(([field, label]) => tableColumn(field, label)).join('')}</tr></thead><tbody>${records.length ? records.map(row => `<tr class="${row.isTotal || row.isSubtotal ? 'summary-row' : ''}">${columns.map(([field]) => {
    if (field === 'group' && (row.isTotal || row.isSubtotal)) return `<td><span class="recruitment-group-badge" data-source-content>${e(row.group)}</span> · <span>${row.isTotal ? '合计' : '小计'}</span></td>`;
    if (numeric.has(field) || field === 'achievement') return `<td class="recruitment-number-cell">${tableValue(field, row[field])}</td>`;
    if (field === 'group' || field === 'grade') return `<td data-source-content><span class="${field === 'group' ? 'recruitment-group-badge' : 'recruitment-grade-badge'}">${e(row[field] || '—')}</span></td>`;
    return `<td${field !== 'startDate' ? ' data-source-content' : ' class="date-cell"'}>${field === 'startDate' ? dateLabel(row[field]) : e(row[field] || '—')}</td>`;
  }).join('')}</tr>`).join('') : `<tr><td colspan="12" class="text-center py-5 text-secondary">暂无数据</td></tr>`}</tbody></table></div><p class="data-caption">汇总使用源表小计与合计，不重复累加明细；日期筛选使用开始日期。</p></section>`;
}
export function mappingNotice(module, sync) {
  const warnings = sync.get(module).data?.warnings || [];
  return warnings.length ? `<div class="info-note mb-3">${icon('info-circle')} 数据映射提示：${warnings.length} 类字段缺失或格式问题。未提供的指标显示为“—”，请核对服务端列映射。</div>` : '';
}
export const legend = (first, second, firstColor = 'blue', secondColor = 'green') => `<div class="chart-legend"><span><b class="legend-dot ${e(firstColor)}"></b>${first}</span><span><b class="legend-dot ${e(secondColor)}"></b>${second}</span></div>`;

export function recruitmentTone(field,value) {
  if (!Number.isFinite(value)) return '';
  if (field==='achievement') return value>=1 ? 'positive' : 'emphasis';
  return ['processing','pending'].includes(field) && value>0 ? 'warning' : '';
}

export function idlPendingNote(value,asOf=today()) {
  return Number.isFinite(value) && asOf>='2026-12-19' && asOf<='2026-12-31' ? '('+t('停招')+')' : '';
}
