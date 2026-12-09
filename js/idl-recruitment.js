import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, filterBar, chartPanel, mappingNotice, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent, iconBadge, escapeHtml as e, empty } from './utils.js';
import { groupSnapshots } from './recruitment-data.js';
import { chart, barSet, lineSet, colors } from './charts.js';
import { t } from './i18n.js';
import { valueLabels } from './chart-value-labels.js';
import { renderStaffing } from './staffing-ui.js';
import {renderIDLTurnover,mountIDLTurnoverChart} from './idl-turnover.js';
export function renderIDL(sync) {
  const { records, summary } = recruitmentContext('idl', sync);
  if (sync.get('idl').data?.layout === 'idl-detail') return renderIDLDetails(sync, records, summary);
  return recruitmentHeading('idl', sync) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid six-kpi">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['招聘需求', 'demand', 'person-plus', 'orange'], ['已招聘', 'hired', 'person-check', 'green'], ['待招聘', 'pending', 'hourglass-split', 'purple'], ['达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: '源表提供 · 无推算' })).join('')}</div>${idlRecruitmentChart()}${renderIDLTurnover(sync)}${renderStaffing()}`;
}
function renderIDLDetails(sync, records, summary) {
  return recruitmentHeading('idl', sync) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid idl-summary-grid">${[
    ['招募需求', 'demand', 'person-plus', 'orange'], ['流程中', 'processing', 'hourglass-split', 'purple'], ['已入职', 'hired', 'person-check', 'green'], ['待招募', 'pending', 'people', ''], ['招募达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: '源表提供 · 无推算' })).join('')}${openPositions(records)}</div>${idlRecruitmentChart()}${renderIDLTurnover(sync)}${renderStaffing()}`;
}
function openPositions(records) {
  const positions = records.filter(row => row.isDetail && !row.isTotal && !row.isSubtotal && typeof row.position === 'string' && row.position.trim() && typeof row.pending === 'number' && Number.isFinite(row.pending) && row.pending > 0);
  return `<section class="panel idl-open-positions" aria-labelledby="idl-open-positions-title"><div class="panel-head"><h2 id="idl-open-positions-title">${iconBadge('briefcase')}<span>${t('在招岗位')}</span></h2><span class="idl-open-count">${t('{count} 项招聘需求', { count: number(positions.length) })}</span></div><div class="idl-open-positions-body">${positions.length ? `<ul class="idl-open-position-list">${positions.map(row => `<li class="idl-open-position"><div class="idl-open-position-info"><strong data-source-content>${e(row.position)}</strong><span data-source-content>${e([row.group, row.department, row.section, row.grade, row.requisition].filter(Boolean).join(' · '))}</span></div><div class="idl-open-position-count"><strong>${number(row.pending)}</strong><span>${t('待招募')}</span></div></li>`).join('')}</ul>` : empty('当前筛选下暂无待招募岗位')}</div></section>`;
}
function idlRecruitmentChart() {
  const legend = '<div class="chart-legend"><span><b class="legend-dot"></b>招募需求</span><span><b class="legend-dot green"></b>已入职</span><span><b class="legend-line red"></b>招募达成率</span></div>';
  return `<div class="recruitment-chart-grid idl-chart-grid">${chartPanel('idl-headcount', 'IDL招募达成率', 'BU1 · BU3 · 周边', legend)}</div>`;
}
export function mountIDLCharts(sync, { enteredAt } = {}) {
  const { records } = recruitmentContext('idl', sync);
  const groups = groupSnapshots(records);
  chart('idl-headcount', 'bar', groups.map(row => row.group), [
    { ...barSet('招募需求', groups.map(row => row.demand)), maxBarThickness: 48, order: 1 },
    { ...barSet('已入职', groups.map(row => row.hired), colors.green), maxBarThickness: 48, order: 1 },
    {
      ...lineSet('招募达成率', groups.map(row => row.achievement == null ? null : row.achievement * 100), colors.coral),
      type: 'line', yAxisID: 'achievement', order: 0, fill: false,
      cubicInterpolationMode: 'monotone', pointRadius: 4, pointHoverRadius: 6,
      pointBackgroundColor: '#fff', pointBorderWidth: 2, borderWidth: 3,
    },
  ], {
    inlinePlugins: [valueLabels],
    layout: { padding: { top: 24 } },
    animation: pageChartAnimation(enteredAt),
    interaction: { mode: 'index', intersect: false },
    scales: {
      y: { beginAtZero: true, title: { display: true, text: t('人数') }, ticks: { precision: 0 }, grid: { color: colors.grid }, border: { display: false } },
      achievement: {
        type: 'linear', position: 'right', beginAtZero: true, suggestedMax: 100,
        title: { display: true, text: t('招募达成率'), color: colors.coralText },
        ticks: { color: colors.coralText, callback: value => `${number(value)}%` },
        grid: { drawOnChartArea: false }, border: { display: false },
      },
    },
    plugins: {
      tooltip: {
        backgroundColor: colors.text, padding: 11, cornerRadius: 6,
        callbacks: { label: context => `${context.dataset.label}: ${number(context.parsed.y)}${context.dataset.yAxisID === 'achievement' ? '%' : ''}` },
      },
    },
  });
  chartEmpty('idl-headcount', groups.some(row => ['demand', 'hired', 'achievement'].some(field => row[field] != null)));
  mountIDLTurnoverChart(sync,{enteredAt});
}
