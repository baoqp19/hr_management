import { taskConnectionStrip } from './task-connection.js';
import { heading, icon, animatedNumber, escapeHtml as e } from './utils.js';
import { renderCompletedActivities } from './completed-activities.js';
import { sourceSummary } from './recruitment-data.js';
import { dlWeeklyReport } from './dl-weekly-data.js';
import { labels } from './i18n.js';
import { moduleStore } from './module-store.js';
import { t } from './i18n.js';
export function workModeStrip(sync) {
  const demo = sync.mode === 'demo';
  const unavailable = !['demo', 'live'].includes(sync.mode);
  return `<div class="mode-strip ${unavailable ? 'error' : demo ? '' : 'live'}"><span>${icon(unavailable ? 'exclamation-circle' : demo ? 'info-circle' : 'shield-check')}${unavailable ? '无法确认服务器数据模式，招聘数据暂不可用。请检查连接后刷新页面。' : demo ? '演示工作区 · 招聘使用示例数据，任务、培训及员工关系更改保存在此浏览器。' : '真实数据模式 · 招聘来自 Google Sheets；任务、培训及员工关系共享保存。'}</span><button data-action="settings">${demo ? '了解数据连接' : '连接设置'}</button></div>${demo ? '' : taskConnectionStrip()}`;
}
function recruitmentCard(module, sync) {
  const state = sync.get(module);
  const weeklyDL = module === 'dl' && state.data?.layout === 'dl-weekly';
  const summary = weeklyDL ? dlWeeklyReport(state.data.records).total : sourceSummary(state.data?.records);
  const idl = module === 'idl';
  const detail = state.data?.layout === 'idl-detail';
  const status = sync.mode === 'demo' ? '示例数据' : state.status === 'success' ? 'Google Sheets · 已同步' : labels.sync[state.status];
  return `<a href="#${module}" class="module-card"><div class="module-card-top"><span class="kpi-icon ${idl ? 'purple' : ''}">${icon(idl ? 'person-badge' : 'person-plus')}</span><div><h3>${module.toUpperCase()} 招募</h3><small>${idl ? 'INDIRECT' : 'DIRECT'} LABOR</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(detail ? summary?.hired : summary?.active)}</strong>${detail ? '已入职' : '在职人数'}</div><div><strong>${animatedNumber(weeklyDL ? summary?.newHires : summary?.demand)}</strong>${weeklyDL ? '本周入职' : '招聘需求'}</div></div><div class="module-foot"><span>${e(status)}</span><span>查看详情</span></div></a>`;
}
export function renderDashboard(sync) {
  const trainingEntries = moduleStore.rows('training');
  const relationEntries = moduleStore.rows('relations');
  const trainingDone = moduleStore.loaded ? trainingEntries.filter(item => item.status === '已完成').length : null;
  const relationDone = moduleStore.loaded ? relationEntries.filter(item => item.status === '已完成').length : null;
  const moduleStatus = t(moduleStore.error ? '同步失败' : moduleStore.status === 'loading' ? '正在加载…' : moduleStore.loaded ? (moduleStore.mode === 'demo' ? '示例工作区' : '共享团队工作区') : '尚未同步');
  return heading('工作总览', '每一项工作，井然有序。一起开启高效的一天。', `<button class="btn btn-light" data-action="export-all">${icon('download')}导出任务</button><button class="btn btn-primary" data-action="new-task">${icon('plus-lg')}新建任务</button>`) + workModeStrip(sync) + `<div class="section-heading"><h2>职能概览</h2><span>各项工作动态，一目了然</span></div><div class="module-grid">${recruitmentCard('dl', sync)}${recruitmentCard('idl', sync)}<a href="#training" class="module-card"><div class="module-card-top"><span class="kpi-icon green">${icon('mortarboard')}</span><div><h3>培训管理</h3><small>LEARNING & DEVELOPMENT</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(moduleStore.loaded ? trainingEntries.length : null)}</strong>培训计划</div><div><strong>${animatedNumber(trainingDone)}</strong>已完成</div></div><div class="module-foot"><span>${e(moduleStatus)}</span><span>查看详情</span></div></a><a href="#relations" class="module-card"><div class="module-card-top"><span class="kpi-icon orange">${icon('people')}</span><div><h3>员工关系</h3><small>EMPLOYEE RELATIONS</small></div>${icon('chevron-right')}</div><div class="module-data"><div><strong>${animatedNumber(moduleStore.loaded ? relationEntries.length : null)}</strong>服务与活动</div><div><strong>${animatedNumber(relationDone)}</strong>已完成</div></div><div class="module-foot"><span>${e(moduleStatus)}</span><span>查看详情</span></div></a></div>` + renderCompletedActivities();
}
