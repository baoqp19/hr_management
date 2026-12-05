import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, recruitmentFilters, filterBar, chartPanel, recruitmentTable, mappingNotice, legend, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent, dateLabel, escapeHtml as e, icon, iconBadge } from './utils.js';
import { dlWeeklyReport, dlWeek, dlGroups } from './dl-weekly-data.js';
import { t } from './i18n.js';
import { groupSnapshots, timeSeries } from './recruitment-data.js';
import { chart, barSet, lineSet, colors } from './charts.js';
import { valueLabels } from './chart-value-labels.js';

const dlChartOptions = animation => ({
  animation,
  inlinePlugins: [valueLabels],
  layout: { padding: { top: 24, left: 8, right: 8 } },
});
export function renderDL(sync) {
  if (sync.get('dl').data?.layout === 'dl-weekly') return renderDLWeekly(sync);
  const { records, summary } = recruitmentContext('dl', sync);
  return recruitmentHeading('dl', sync) + filterBar('dl', sync) + mappingNotice('dl', sync) + `<div class="kpi-grid">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['本周招聘需求', 'demand', 'person-plus', 'orange'], ['每日新招聘人数', 'newHires', 'person-check', 'purple'],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: number(summary?.[field]), unit: '人', icon, color, meta: '最新快照 · 源表指标' })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '最新日期 · 按业务组别', legend('编制', '在职'))}${chartPanel('dl-daily', '每日新招聘人数', '每日数据 · 按源表日期展示')}${chartPanel('dl-weekly', '每周招聘需求', '每周数据 · 不根据在职人数推算')}</div>${recruitmentTable(records, ['budget', 'active', 'demand', 'newHires'])}`;
}
export function mountDLCharts(sync, { enteredAt } = {}) {
  if (sync.get('dl').data?.layout === 'dl-weekly') return mountDLWeeklyCharts(sync, { enteredAt });
  const animation = pageChartAnimation(enteredAt);
  const { records } = recruitmentContext('dl', sync);
  const groups = groupSnapshots(records);
  const daily = timeSeries(records, 'daily', 'newHires', { snapshotFallback: true });
  const weekly = timeSeries(records, 'weekly', 'demand');
  chart('dl-headcount', 'bar', groups.map(row => row.group), [barSet('编制', groups.map(row => row.budget)), barSet('在职', groups.map(row => row.active), colors.green)], dlChartOptions(animation));
  chart('dl-daily', 'line', daily.labels, [lineSet('新招聘人数', daily.values)], dlChartOptions(animation));
  chart('dl-weekly', 'bar', weekly.labels, [barSet('招聘需求', weekly.values)], dlChartOptions(animation));
  chartEmpty('dl-headcount', groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-daily', daily.values.some(value => value !== null));
  chartEmpty('dl-weekly', weekly.values.some(value => value !== null));
}

const weeklyContext = sync => dlWeeklyReport(sync.get('dl').data?.records, recruitmentFilters('dl'));
const periodLabel = (start, end) => `${dateLabel(start)} – ${dateLabel(end)}`;

function renderDLWeekly(sync) {
  const report = weeklyContext(sync);
  const filter = recruitmentFilters('dl');
  const period = periodLabel(report.start, report.end);
  const latest = report.snapshotDate ? dateLabel(report.snapshotDate) : t('暂无数据');
  const cards = filter.group ? report.groups : [...report.groups, report.total];
  return recruitmentHeading('dl', sync) + `<section class="panel mb-4 dl-week-filter"><div class="filters"><label>${icon('calendar-week')} ${t('报告周')}<select class="form-select" data-recruit-filter="week" aria-label="${t('报告周')}">${[...new Set([report.start, ...report.weeks])].sort().reverse().map(start => `<option value="${e(start)}" ${start === report.start ? 'selected' : ''}>${periodLabel(start, dlWeek(start).end)}</option>`).join('')}</select></label><select class="form-select" data-recruit-filter="group" aria-label="${t('业务组别')}"><option value="">${t('全部组别')}</option>${dlGroups.map(bu => `<option value="${bu}" ${filter.group === bu ? 'selected' : ''}>${bu}</option>`).join('')}</select><button class="filter-reset" id="reset-recruit-filters">${t('重置筛选')}</button></div><p>${t('统计周期：上周六至本周五。入职、离职按日期累计，在职与编制取同一天的最新数据。')}</p></section>`
    + mappingNotice('dl', sync)
    + (report.start !== report.current.start ? `<div class="info-note mb-3">${icon('info-circle')}${t('当前显示源表最近有在职数据的报告周；可切换报告周查看其他周期。')}</div>` : '')
    + `<div class="kpi-grid dl-summary-grid">${[
      ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['本周入职', 'newHires', 'person-plus', 'purple'], ['本周离职', 'resignations', 'box-arrow-right', 'orange'],
    ].map(([label, field, symbol, color]) => kpi({ label, value:number(report.summary[field]), countValue:report.summary[field], unit:'人', icon:symbol, color,
      meta:['budget', 'active'].includes(field) ? `${t('在职数据截至')} ${latest}` : `${period}<br>${t('已录入 {days}/7 天', {days:report.summary[`${field}Days`]})}` })).join('')}</div>`
    + `<section class="dl-weekly-section" aria-labelledby="dl-weekly-title"><div class="section-heading"><h2 id="dl-weekly-title">${t('每周人力概览')}</h2><span>${period}</span></div><div class="dl-bu-grid">${cards.map(row => `<article class="panel dl-bu-card" data-dl-group="${e(row.group)}"><div class="dl-bu-heading"><h3>${row.isTotal ? t('合计') : e(row.group)}</h3><span>${t('在职数据截至')} ${latest}</span></div><div class="dl-bu-rate"><span>${t('满编率')}</span><strong>${percent(row.achievement)}</strong></div><div class="staffing-meter" aria-hidden="true"><span style="width:${row.achievement == null ? 0 : Math.max(0, Math.min(100, row.achievement * 100))}%"></span></div><dl>${[['编制','budget'], ['在职','active'], ['本周入职','newHires'], ['本周离职','resignations']].map(([label, field]) => `<div><dt>${t(label)}</dt><dd data-dl-metric="${field}">${number(row[field])}</dd>${['newHires','resignations'].includes(field) ? `<small>${t('已录入 {days}/7 天', {days:row[`${field}Days`]})}</small>` : ''}</div>`).join('')}</dl></article>`).join('')}</div><p class="data-caption">${t('满编率 = 在职 ÷ 编制 × 100%；合计按 BU1 与 BU3 相加后计算，不平均各 BU 的百分比。')}</p></section>`
    + `<div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '报告周内最新在职数据', legend('编制', '在职'))}${chartPanel('dl-weekly-flows', '本周入职与离职', '周六至周五 · 每日数据', legend('入职', '离职'))}</div>`
    + dlDailyTable(sync.get('dl').data.records, report, filter.group);
}

function dlDailyTable(records, report, group) {
  const rows = records.filter(row => row.date >= report.start && row.date <= report.end && (!group || row.group === group));
  const fields = ['budget','active','newHires','resignations','achievement'];
  return `<section class="panel recruitment-data-panel"><div class="panel-head"><h2>${iconBadge('table')}${t('每日人力明细')}</h2></div><div class="table-responsive recruitment-detail-scroll"><table class="table recruitment-detail-table dl-daily-table"><caption class="visually-hidden">${t('每日人力明细')}</caption><thead><tr>${['组别','日期','编制','在职','入职','离职','满编率'].map(label => `<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr class="${row.isTotal ? 'summary-row' : ''}"><td>${row.isTotal ? t('合计') : e(row.group)}</td><td>${dateLabel(row.date)}</td>${fields.map(field => `<td class="recruitment-number-cell">${field === 'achievement' ? percent(row[field]) : number(row[field])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="data-caption">${t('入职直接使用源表“入职”，不扣减“放弃”。空白日期不按 0 处理；周累计仅合计已录入日期，请核对录入天数。')}</p></section>`;
}

function mountDLWeeklyCharts(sync, { enteredAt } = {}) {
  const report = weeklyContext(sync);
  const animation = pageChartAnimation(enteredAt);
  chart('dl-headcount', 'bar', report.groups.map(row => row.group), [barSet('编制', report.groups.map(row => row.budget)), barSet('在职', report.groups.map(row => row.active), colors.green)], dlChartOptions(animation));
  chart('dl-weekly-flows', 'line', report.dates.map(dateLabel), [lineSet('入职', report.newHires), lineSet('离职', report.resignations, colors.green)], dlChartOptions(animation));
  chartEmpty('dl-headcount', report.groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-weekly-flows', [...report.newHires, ...report.resignations].some(value => value !== null));
}
