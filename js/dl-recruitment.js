import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, filterBar, chartPanel, recruitmentTable, mappingNotice, legend, chartEmpty } from './recruitment-ui.js';
import { kpi, number } from './utils.js';
import { groupSnapshots, timeSeries } from './recruitment-data.js';
import { chart, barSet, lineSet, colors } from './charts.js';
export function renderDL(sync) {
  const { records, summary } = recruitmentContext('dl', sync);
  return recruitmentHeading('dl', sync) + filterBar('dl', sync) + mappingNotice('dl', sync) + `<div class="kpi-grid">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['本周招聘需求', 'demand', 'person-plus', 'orange'], ['每日新招聘人数', 'newHires', 'person-check', 'purple'],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: number(summary?.[field]), unit: '人', icon, color, meta: '最新快照 · 源表指标' })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '最新日期 · 按业务组别', legend('编制', '在职'))}${chartPanel('dl-daily', '每日新招聘人数', '每日数据 · 按源表日期展示')}${chartPanel('dl-weekly', '每周招聘需求', '每周数据 · 不根据在职人数推算')}</div>${recruitmentTable(records, ['budget', 'active', 'demand', 'newHires'])}`;
}
export function mountDLCharts(sync, { enteredAt } = {}) {
  const animation = pageChartAnimation(enteredAt);
  const { records } = recruitmentContext('dl', sync);
  const groups = groupSnapshots(records);
  const daily = timeSeries(records, 'daily', 'newHires', { snapshotFallback: true });
  const weekly = timeSeries(records, 'weekly', 'demand');
  chart('dl-headcount', 'bar', groups.map(row => row.group), [barSet('编制', groups.map(row => row.budget)), barSet('在职', groups.map(row => row.active), colors.green)], { animation });
  chart('dl-daily', 'line', daily.labels, [lineSet('新招聘人数', daily.values)], { animation });
  chart('dl-weekly', 'bar', weekly.labels, [barSet('招聘需求', weekly.values)], { animation });
  chartEmpty('dl-headcount', groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-daily', daily.values.some(value => value !== null));
  chartEmpty('dl-weekly', weekly.values.some(value => value !== null));
}
