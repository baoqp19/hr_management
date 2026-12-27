import { getTasks, taskStats, isOverdue } from './task-store.js';
import { labels } from './i18n.js';
import { heading, kpi, percent, escapeHtml as e } from './utils.js';
import { chartPanel } from './recruitment-ui.js';
import { chart, barSet, plotColors as colors } from './charts.js';
export function renderAnalytics() {
  const tasks = getTasks();
  const stats = taskStats();
  const owners = [...new Set(tasks.map(task => task.owner))];
  return heading('工作分析', '以当前任务数据为依据，了解团队工作分布与完成情况。') + `<div class="kpi-grid">${[
    { label: '工作完成率', value: percent(stats.completion), icon: 'bullseye' },
    { label: '任务总数', value: stats.total, icon: 'clipboard2-check', color: 'purple' },
    { label: '责任人', value: owners.length, icon: 'people', color: 'green' },
    { label: '逾期任务', value: stats.overdue, icon: 'exclamation-circle', color: 'red', tone: 'negative' },
  ].map(data => kpi({ ...data, meta: '当前浏览器 · 示例任务' })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('analytics-category', '各职能工作量', '任务数量与完成数量')}${chartPanel('analytics-owner', '责任人任务分布', '当前任务分配情况')}</div><section class="panel"><div class="panel-head"><h2>职能工作汇总</h2><span class="tag grey">当前任务数据</span></div><div class="table-responsive mt-3"><table class="table"><caption class="visually-hidden">各职能任务汇总</caption><thead><tr>${['职能类别', '任务总数', '进行中', '已完成', '已逾期', '完成率'].map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${Object.entries(labels.categories).map(([key, label]) => {
    const data = taskStats(tasks.filter(task => task.category === key));
    return `<tr><td>${e(label)}</td><td>${data.total}</td><td>${data.inprogress}</td><td>${data.done}</td><td>${data.overdue}</td><td>${percent(data.completion)}</td></tr>`;
  }).join('')}</tbody></table></div><p class="data-caption">完成率 = 已完成任务数 ÷ 任务总数。逾期指未完成且截止日期早于今天；逾期任务也可属于“进行中”。</p></section>`;
}
export function mountAnalyticsCharts() {
  const tasks = getTasks();
  const keys = Object.keys(labels.categories);
  const owners = [...new Set(tasks.map(task => task.owner))];
  chart('analytics-category', 'bar', Object.values(labels.categories), [barSet('全部任务', keys.map(key => tasks.filter(task => task.category === key).length)), barSet('已完成', keys.map(key => tasks.filter(task => task.category === key && task.status === 'done').length), colors.green)], { plugins: { legend: { display: true, position: 'bottom', labels: { usePointStyle: true, padding: 20 } } } });
  chart('analytics-owner', 'bar', owners, [barSet('全部任务', owners.map(owner => tasks.filter(task => task.owner === owner).length), colors.blue), barSet('逾期任务', owners.map(owner => tasks.filter(task => task.owner === owner && isOverdue(task)).length), colors.red)], { plugins: { legend: { display: true, position: 'bottom', labels: { usePointStyle: true, padding: 20 } } } });
}
