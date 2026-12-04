import { pageChartAnimation } from './page-motion.js';
import { getTasks, taskStats, isOverdue } from './task-store.js';
import { taskConnectionStrip } from './task-connection.js';
import { heading, icon, iconBadge, kpi, animatedNumber, percent, escapeHtml as e } from './utils.js';
import { taskTable, taskRows } from './task-table.js';
import { sourceSummary } from './recruitment-data.js';
import { chart, barSet, donut, colors } from './charts.js';
import { labels, localize } from './i18n.js';
import { moduleStore } from './module-store.js';
import { t } from './i18n.js';
let dashboardTab = '';
function previewTasks() {
  return getTasks().filter(task => !dashboardTab || (dashboardTab === 'overdue' ? isOverdue(task) : task.status === dashboardTab))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.dueDate.localeCompare(b.dueDate)).slice(0, 5);
}
export function workModeStrip(sync) {
  const demo = sync.mode === 'demo';
  const unavailable = !['demo', 'live'].includes(sync.mode);
  return `<div class="mode-strip ${unavailable ? 'error' : demo ? '' : 'live'}"><span>${icon(unavailable ? 'exclamation-circle' : demo ? 'info-circle' : 'shield-check')}${unavailable ? '无法确认服务器数据模式，招聘数据暂不可用。请检查连接后刷新页面。' : demo ? '演示工作区 · 招聘使用示例数据，任务、培训及员工关系更改保存在此浏览器。' : '真实数据模式 · 招聘来自 Google Sheets；任务、培训及员工关系共享保存。'}</span><button data-action="settings">${demo ? '了解数据连接' : '连接设置'}</button></div>${demo ? '' : taskConnectionStrip()}`;
}
function recruitmentCard(module, sync) {
  const state = sync.get(module);
  const summary = sourceSummary(state.data?.records);
  const idl = module === 'idl';
  const detail = state.data?.layout === 'idl-detail';
  const status = sync.mode === 'demo' ? '示例数据' : state.status === 'success' ? 'Google Sheets · 已同步' : labels.sync[state.status];
  return `<a href="#${module}" class="module-card"><div class="module-card-top"><span class="kpi-icon ${idl ? 'purple' : ''}">${icon(idl ? 'person-badge' : 'person-plus')}</span><div><h3>${module.toUpperCase()} 招募</h3><small>${idl ? 'INDIRECT' : 'DIRECT'} LABOR</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(detail ? summary?.hired : summary?.active)}</strong>${detail ? '已入职' : '在职人数'}</div><div><strong>${animatedNumber(summary?.demand)}</strong>招聘需求</div></div><div class="module-foot"><span>${e(status)}</span><span>查看详情</span></div></a>`;
}
export function renderDashboard(sync) {
  const stats = taskStats();
  const trainingEntries = moduleStore.rows('training');
  const relationEntries = moduleStore.rows('relations');
  const trainingDone = moduleStore.loaded ? trainingEntries.filter(item => item.status === '已完成').length : null;
  const relationDone = moduleStore.loaded ? relationEntries.filter(item => item.status === '已完成').length : null;
  const moduleStatus = t(moduleStore.error ? '同步失败' : moduleStore.status === 'loading' ? '正在加载…' : moduleStore.loaded ? (moduleStore.mode === 'demo' ? '示例工作区' : '共享团队工作区') : '尚未同步');
  return heading('工作总览', '每一项工作，井然有序。一起开启高效的一天。', `<button class="btn btn-light" data-action="export-all">${icon('download')}导出任务</button><button class="btn btn-primary" data-action="new-task">${icon('plus-lg')}新建任务</button>`) + workModeStrip(sync) + `<div class="kpi-grid">${[
    { label: '任务总数', value: stats.total, icon: 'clipboard2-check', meta: `${icon('layers')}覆盖 <span class="accent">${new Set(getTasks().map(task => task.category)).size}</span> 个职能类别` },
    { label: '进行中', value: stats.inprogress, icon: 'hourglass-split', color: 'orange', meta: `${icon('clock')}持续跟进，稳步推进` },
    { label: '已完成', value: stats.done, icon: 'check2-circle', color: 'green', meta: `<span class="good">${icon('check2')}完成率 ${percent(stats.completion)}</span>` },
    { label: '已逾期', value: stats.overdue, icon: 'exclamation-circle', color: 'red', meta: `<span class="${stats.overdue ? 'danger' : 'good'}">${icon('flag')}${stats.overdue ? '需要优先关注的任务' : '所有任务均按时推进'}</span>` },
  ].map(data => kpi({ ...data, unit: '项' })).join('')}</div><div class="chart-row"><section class="panel"><div class="panel-head"><div><h2>${iconBadge('bar-chart-line')}职能工作分布</h2><p>各职能任务数量与完成情况</p></div><div class="chart-legend"><span><b class="legend-dot"></b>全部任务</span><span><b class="legend-dot green"></b>已完成</span></div></div><div class="panel-body"><div class="chart-box"><canvas id="dashboard-distribution" role="img" aria-label="各职能任务总数与已完成数量"></canvas></div></div></section><section class="panel"><div class="panel-head"><div><h2>${iconBadge('pie-chart', 'green')}任务完成情况</h2><p>团队整体工作进度</p></div><a href="#analytics" class="panel-action" aria-label="查看工作分析">${icon('three-dots')}</a></div><div class="panel-body"><div class="completion-chart"><canvas id="dashboard-completion" role="img" aria-label="已完成 ${stats.done} 项，进行中 ${stats.inprogress} 项，未开始 ${stats.todo} 项"></canvas><div class="completion-center"><strong>${animatedNumber(stats.completion, { format: 'percent' })}</strong><span>整体完成率</span></div></div><div class="completion-legend"><div><span><b class="legend-dot green"></b>已完成</span><strong>${animatedNumber(stats.done)}</strong></div><div><span><b class="legend-dot"></b>进行中</span><strong>${animatedNumber(stats.inprogress)}</strong></div><div><span><b class="legend-dot grey"></b>未开始</span><strong>${animatedNumber(stats.todo)}</strong></div></div></div></section></div><div class="section-heading"><h2>职能概览</h2><span>各项工作动态，一目了然</span></div><div class="module-grid">${recruitmentCard('dl', sync)}${recruitmentCard('idl', sync)}<a href="#training" class="module-card"><div class="module-card-top"><span class="kpi-icon green">${icon('mortarboard')}</span><div><h3>培训管理</h3><small>LEARNING & DEVELOPMENT</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(moduleStore.loaded ? trainingEntries.length : null)}</strong>培训计划</div><div><strong>${animatedNumber(trainingDone)}</strong>已完成</div></div><div class="module-foot"><span>${e(moduleStatus)}</span><span>查看详情</span></div></a><a href="#relations" class="module-card"><div class="module-card-top"><span class="kpi-icon orange">${icon('people')}</span><div><h3>员工关系</h3><small>EMPLOYEE RELATIONS</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(moduleStore.loaded ? relationEntries.length : null)}</strong>服务与活动</div><div><strong>${animatedNumber(relationDone)}</strong>已完成</div></div><div class="module-foot"><span>${e(moduleStatus)}</span><span>查看详情</span></div></a></div><section class="panel tasks-panel"><div class="panel-head"><div><h2>${iconBadge('list-task', 'purple')}重点工作任务</h2><p>优先关注近期与待完成事项</p></div><a href="#tasks" class="panel-action">查看全部 ${icon('chevron-right')}</a></div><div class="tabs-bar" id="dashboard-task-tabs">${[['', '全部任务', stats.total], ['inprogress', '进行中', stats.inprogress], ['done', '已完成', stats.done], ['overdue', '已逾期', stats.overdue]].map(([key, label, count]) => `<button class="tab-button ${dashboardTab === key ? 'active' : ''}" data-dashboard-tab="${key}" aria-pressed="${dashboardTab === key}">${label}<span>${count}</span></button>`).join('')}</div>${taskTable(previewTasks(), 'dashboard-task-rows')}<div class="table-footer"><span id="dashboard-task-count">显示 ${previewTasks().length} 项重点任务</span><a href="#tasks">进入任务管理 ${icon('chevron-right')}</a></div></section>`;
}
export function mountDashboardCharts({ enteredAt } = {}) {
  const tasks = getTasks();
  const stats = taskStats();
  const keys = Object.keys(labels.categories);
  const animation = pageChartAnimation(enteredAt);
  chart('dashboard-distribution', 'bar', Object.values(labels.categories), [barSet('全部任务', keys.map(key => tasks.filter(task => task.category === key).length)), barSet('已完成', keys.map(key => tasks.filter(task => task.category === key && task.status === 'done').length), colors.green)], { animation });
  donut('dashboard-completion', ['已完成', '进行中', '未开始'], [stats.done, stats.inprogress, stats.todo], [colors.green, colors.blue, colors.grey], { animation });
  document.querySelectorAll('[data-dashboard-tab]').forEach(button => button.addEventListener('click', () => {
    dashboardTab = button.dataset.dashboardTab;
    document.querySelectorAll('[data-dashboard-tab]').forEach(item => { item.classList.toggle('active', item === button); item.setAttribute('aria-pressed', String(item === button)); });
    document.querySelector('#dashboard-task-rows').innerHTML = taskRows(previewTasks());
    document.querySelector('#dashboard-task-count').textContent = `显示 ${previewTasks().length} 项重点任务`;
    localize(document.querySelector('#app-view'));
  }));
}
