import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, recruitmentFilters, filterBar, chartPanel, recruitmentTable, mappingNotice, legend, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent, dateLabel, escapeHtml as e, icon, iconBadge } from './utils.js';
import { dlWeeklyReport, dlWeek } from './dl-weekly-data.js';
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
  return recruitmentHeading('dl', sync, {compact:true}) + filterBar('dl', sync) + mappingNotice('dl', sync) + `<div class="kpi-grid">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['本周招聘需求', 'demand', 'person-plus', 'orange'], ['每日新招聘人数', 'newHires', 'person-check', 'purple'],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: number(summary?.[field]), unit: '人', icon, color, meta:null })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '最新日期 · 按部门', legend('编制', '在职'))}${chartPanel('dl-daily', '每日新招聘人数', '每日数据 · 按源表日期展示')}${chartPanel('dl-weekly', '每周招聘需求', '每周数据 · 不根据在职人数推算')}</div>${recruitmentTable(records, ['budget', 'active', 'demand', 'newHires'])}`;
}
export function mountDLCharts(sync, { enteredAt } = {}) {
  if (sync.get('dl').data?.layout === 'dl-weekly') return mountDLWeeklyCharts(sync, { enteredAt });
  const animation = pageChartAnimation(enteredAt);
  const { records } = recruitmentContext('dl', sync);
  const groups = groupSnapshots(records);
  const daily = timeSeries(records, 'daily', 'newHires', { snapshotFallback: true });
  const weekly = timeSeries(records, 'weekly', 'demand');
  chart('dl-headcount', 'bar', groups.map(row => row.group), [barSet('编制', groups.map(row => row.budget)), barSet('在职', groups.map(row => row.active), colors.green)], dlChartOptions(animation));
  chart('dl-daily', 'line', daily.labels, [lineSet('新招聘人数', daily.values, colors.green)], dlChartOptions(animation));
  chart('dl-weekly', 'bar', weekly.labels, [barSet('招聘需求', weekly.values, colors.purple)], dlChartOptions(animation));
  chartEmpty('dl-headcount', groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-daily', daily.values.some(value => value !== null));
  chartEmpty('dl-weekly', weekly.values.some(value => value !== null));
}

const weeklyContext = sync => dlWeeklyReport(sync.get('dl').data?.records, recruitmentFilters('dl'));
const periodLabel = (start, end) => `${dateLabel(start)} – ${dateLabel(end)}`;

function channelBreakdown(channels) {
  return `<div class="dl-hire-channels">${channels.map(({label,count,share}) =>
    `<div><span>${t(label)}</span><strong>${number(count)}${count == null ? '' : ' ' + t('人')} <span>(${percent(share)})</span></strong></div>`
  ).join('')}</div>`;
}

function renderDLWeekly(sync) {
  const report = weeklyContext(sync);
  const filter = recruitmentFilters('dl');

  const latest = report.snapshotDate ? dateLabel(report.snapshotDate) : t('暂无数据');
  const cards = filter.group ? report.groups : [...report.groups, report.total];
  return recruitmentHeading('dl', sync, {compact:true}) + `<section class="panel mb-4 dl-week-filter"><div class="filters"><label>${icon('calendar-week')} ${t('报告周')}<select class="form-select" data-recruit-filter="week" aria-label="${t('报告周')}">${[...new Set([report.start, ...report.weeks])].sort().reverse().map(start => `<option value="${e(start)}" ${start === report.start ? 'selected' : ''}>${periodLabel(start, dlWeek(start).end)}</option>`).join('')}</select></label><select class="form-select" data-recruit-filter="group" aria-label="${t('部门')}"><option value="">${t('全部部门')}</option>${report.departments.map(bu => `<option value="${e(bu)}" ${filter.group === bu ? 'selected' : ''}>${e(bu)}</option>`).join('')}</select><button class="filter-reset" id="reset-recruit-filters">${t('重置筛选')}</button></div></section>`
    + mappingNotice('dl', sync)
    + staffingOverview(report, cards, latest)
    + `<div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '报告周内最新在职数据', legend('编制', '在职'))}${chartPanel('dl-weekly-flows', '本周入职与离职', '周六至周五 · 每日数据', legend('入职', '离职', 'green', 'coral'))}</div>`
    + dlDailyTable(sync.get('dl').data.records, report, filter.group);
}

function dlDailyTable(records, report, group) {
  const rows = records.filter(row => row.date >= report.start && row.date <= report.end && (!group || row.group === group));
  const fields = ['budget','active','newHires','resignations','achievement'];
  return `<section class="panel recruitment-data-panel"><div class="panel-head"><h2>${iconBadge('table')}${t('每日人力明细')}</h2></div><div class="table-responsive recruitment-detail-scroll"><table class="table recruitment-detail-table dl-daily-table"><caption class="visually-hidden">${t('每日人力明细')}</caption><thead><tr>${['部门','日期','编制','在职','入职','离职','满编率'].map(label => `<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr class="${row.isTotal ? 'summary-row' : ''}"><td>${row.isTotal ? t('合计') : e(row.group)}</td><td>${dateLabel(row.date)}</td>${fields.map(field => `<td class="recruitment-number-cell">${field === 'achievement' ? percent(row[field]) : number(row[field])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="data-caption">${t('入职使用源表“实际入职 / 实际”。空白日期不按 0 处理；周累计仅合计已录入日期，请核对录入天数。')}</p></section>`;
}

function mountDLWeeklyCharts(sync, { enteredAt } = {}) {
  const report = weeklyContext(sync);
  const animation = pageChartAnimation(enteredAt);
  chart('dl-headcount', 'bar', report.groups.map(row => row.group), [barSet('编制', report.groups.map(row => row.budget)), barSet('在职', report.groups.map(row => row.active), colors.green)], dlChartOptions(animation));
  chart('dl-weekly-flows', 'line', report.dates.map(dateLabel), [lineSet('入职', report.newHires, colors.green), lineSet('离职', report.resignations, colors.coral)], dlChartOptions(animation));
  chartEmpty('dl-headcount', report.groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-weekly-flows', [...report.newHires, ...report.resignations].some(value => value !== null));
}

const staffingStats = [
  ['budget','编制','people-fill'],
  ['active','在职','person-check-fill'],
  ['newHires','本周入职','person-plus-fill'],
];

function staffingOverview(report, cards, latest) {
  const {summary} = report;
  const name = row => row.isTotal ? t('合计') : e(row.group);
  const people = value => number(value) + (value == null ? '' : ` <small>${t('人')}</small>`);
  const fill = row => Math.min(100, Math.max(0, (row.achievement ?? 0) * 100));
  const meter = row => `<div class="dl-meter" aria-hidden="true"><i style="width:${fill(row)}%"></i></div>`;
  const ring = large => `<div class="dl-dial" style="--fill:${fill(summary)}%">
    <strong>${percent(summary.achievement)}</strong>${large ? `<small>${t('满编率')}</small>` : ''}
  </div>`;
  const gap = summary.active == null || summary.budget == null ? null : Math.max(0,summary.budget-summary.active);
  const coverage = (row,key) => t('已录入 {days}/7 天',{days:row[key+'Days']});
  return `<section class="dl-board" aria-label="${t('每周人力概览')}">
    <div class="dl-totals">
      ${staffingStats.map(([key,label,symbol]) => `<article>
        <div class="dl-stat">${icon(symbol)}<div>${t(label)}<b>${people(summary[key])}</b></div></div>
        ${key==='newHires' ? channelBreakdown(report.channels) : ''}
      </article>`).join('')}
      <article class="dl-rate"><div class="dl-stat">${icon('bullseye')}${t('满编率')}</div>${ring(false)}</article>
    </div>
    <div class="dl-comparison">
      <article><h2>${icon('bar-chart-line-fill')}${t('各部门达成情况')}</h2>
        <div class="table-responsive"><table>
          <thead><tr><th>${t('部门')}</th>${staffingStats.map(([,label])=>`<th>${t(label)}</th>`).join('')}<th>${t('满编率')}</th></tr></thead>
          <tbody>${cards.map(row=>`<tr class="${row.isTotal?'dl-total':''}">
            <th scope="row">${name(row)}</th>${staffingStats.map(([key])=>`<td>${number(row[key])}</td>`).join('')}
            <td>${percent(row.achievement)} ${row.isTotal?'':meter(row)}</td></tr>`).join('')}</tbody>
        </table></div>
      </article>
      <article><h2>${icon('pie-chart-fill')}${t('整体完成情况')}</h2>
        <div class="dl-completion">${ring(true)}
          <div class="dl-key">${[['在职',summary.active,summary.achievement],['编制缺口',gap,summary.budget>0 && gap!=null ? gap/summary.budget : null]].map(([label,value,ratio]) =>
            `<div><span>${t(label)}</span><b>${people(value)}</b><small>(${percent(ratio)})</small></div>`).join('')}
          </div>
        </div>
      </article>
    </div>
    <div class="dl-departments">${cards.map(row=>`<article data-dl-group="${e(row.group)}">
      <header><b>${name(row)}</b><span>${t('满编率')} <strong>${percent(row.achievement)}</strong></span></header>
      ${meter(row)}
      <dl>${staffingStats.map(([key,label,symbol])=>`<div><dt>${icon(symbol)}${t(label)}</dt>
        <dd><b data-dl-metric="${key}">${number(row[key])}</b> <small>${t('人')}</small></dd></div>`).join('')}</dl>
      <footer><span>${t('本周入职')} · ${coverage(row,'newHires')}</span>
        <span>${t('本周离职')} <b>${number(row.resignations)}</b> · ${coverage(row,'resignations')}</span></footer>
    </article>`).join('')}</div>
    <p class="data-caption">${t('在职数据截至')} ${latest} · ${t('满编率 = 在职 ÷ 编制 × 100%；合计按各部门在职总人数与编制总人数计算。')}</p>
  </section>`;
}
