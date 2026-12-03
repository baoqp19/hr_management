import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, filterBar, chartPanel, recruitmentTable, idlDetailTable, mappingNotice, legend, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent } from './utils.js';
import { groupSnapshots } from './recruitment-data.js';
import { chart, barSet, colors } from './charts.js';
export function renderIDL(sync) {
  const { records, summary } = recruitmentContext('idl', sync);
  if (sync.get('idl').data?.layout === 'idl-detail') return renderIDLDetails(sync, records, summary);
  return recruitmentHeading('idl', sync) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid six-kpi">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['招聘需求', 'demand', 'person-plus', 'orange'], ['已招聘', 'hired', 'person-check', 'green'], ['待招聘', 'pending', 'hourglass-split', 'purple'], ['达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: '源表提供 · 无推算' })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('idl-headcount', '编制与在职对比', 'BU1 · BU3 · 周边', legend('编制', '在职'))}${chartPanel('idl-demand', '需求与已招聘对比', '各组别源表指标', legend('招聘需求', '已招聘'))}${chartPanel('idl-rate', '各组别达成率', '直接使用源表达成率，不自行计算')}${chartPanel('idl-progress', 'IDL 招聘进度', '已招聘与待招聘 · 使用源表数量', legend('已招聘', '待招聘'))}</div>${recruitmentTable(records, ['budget', 'active', 'demand', 'hired', 'pending', 'achievement'])}`;
}
function renderIDLDetails(sync, records, summary) {
  return recruitmentHeading('idl', sync) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid">${[
    ['招募需求', 'demand', 'person-plus', 'orange'], ['流程中', 'processing', 'hourglass-split', 'purple'], ['已入职', 'hired', 'person-check', 'green'], ['待招募', 'pending', 'people', ''], ['招募达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: '源表提供 · 无推算' })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('idl-headcount', '招募需求与已入职', 'BU1 · BU3 · 周边', legend('招募需求', '已入职'))}${chartPanel('idl-demand', '流程中与待招募', '各组别源表指标', legend('流程中', '待招募'))}${chartPanel('idl-rate', '各组别达成率', '直接使用源表达成率，不自行计算')}${chartPanel('idl-progress', 'IDL 招聘进度', '各组别源表指标', legend('已入职', '待招募'))}</div>${idlDetailTable(records)}`;
}
export function mountIDLCharts(sync, { enteredAt } = {}) {
  const animation = pageChartAnimation(enteredAt);
  const { records } = recruitmentContext('idl', sync);
  const groups = groupSnapshots(records);
  const labels = groups.map(row => row.group);
  if (sync.get('idl').data?.layout === 'idl-detail') {
    chart('idl-headcount', 'bar', labels, [barSet('招募需求', groups.map(row => row.demand)), barSet('已入职', groups.map(row => row.hired), colors.green)], { animation });
    chart('idl-demand', 'bar', labels, [barSet('流程中', groups.map(row => row.processing)), barSet('待招募', groups.map(row => row.pending), colors.green)], { animation });
    chart('idl-rate', 'bar', labels, [barSet('达成率 (%)', groups.map(row => row.achievement == null ? null : row.achievement * 100), colors.purple)], { animation, scales: { y: { beginAtZero: true, suggestedMax: 100 } } });
    chart('idl-progress', 'bar', labels, [barSet('已入职', groups.map(row => row.hired)), barSet('待招募', groups.map(row => row.pending), colors.green)], { animation, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } });
    for (const [id, fields] of [['idl-headcount', ['demand', 'hired']], ['idl-demand', ['processing', 'pending']], ['idl-rate', ['achievement']], ['idl-progress', ['hired', 'pending']]]) chartEmpty(id, groups.some(row => fields.some(field => row[field] != null)));
    return;
  }
  chart('idl-headcount', 'bar', labels, [barSet('编制', groups.map(row => row.budget)), barSet('在职', groups.map(row => row.active), colors.green)], { animation });
  chart('idl-demand', 'bar', labels, [barSet('招聘需求', groups.map(row => row.demand)), barSet('已招聘', groups.map(row => row.hired), colors.green)], { animation });
  chart('idl-rate', 'bar', labels, [barSet('达成率 (%)', groups.map(row => row.achievement == null ? null : row.achievement * 100), colors.purple)], { animation, scales: { y: { beginAtZero: true, suggestedMax: 100, ticks: { callback: value => `${value}%` }, grid: { color: '#f0f3f8' }, border: { display: false } } } });
  chart('idl-progress', 'bar', labels, [barSet('已招聘', groups.map(row => row.hired)), barSet('待招聘', groups.map(row => row.pending), colors.green)], { animation, scales: { x: { stacked: true, grid: { display: false }, border: { display: false } }, y: { stacked: true, beginAtZero: true, grid: { color: '#f0f3f8' }, border: { display: false } } } });
  for (const [id, fields] of [['idl-headcount', ['budget', 'active']], ['idl-demand', ['demand', 'hired']], ['idl-rate', ['achievement']], ['idl-progress', ['hired', 'pending']]]) chartEmpty(id, groups.some(row => fields.some(field => row[field] != null)));
}
