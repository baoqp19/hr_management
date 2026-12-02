import { getTaskState, legacyTasks, taskWriteError } from './task-store.js';
import { icon, escapeHtml as e } from './utils.js';
import { zh } from './i18n.js';
export function taskConnectionStrip() {
  const state = getTaskState();
  const messages = {
    local: '示例任务 · 仅存储在当前浏览器，与 Google Sheets 招聘数据独立。',
    unconfigured: '管理员尚未配置共享任务数据库，请完成 Firebase 连接。',
    'signed-out': '请登录后管理共享任务',
    connecting: '正在连接共享任务…',
    connected: '任务已实时连接，所有成员的更改会自动同步',
    reconnecting: '实时连接已中断，正在重新连接；请等待连接恢复后再保存。',
  };
  const count = legacyTasks().length;
  return `<div data-task-connection><div class="mode-strip ${['unconfigured', 'reconnecting'].includes(state.status) ? 'error' : state.status === 'connected' ? 'live' : ''}" role="status">${icon(state.status === 'connected' ? 'cloud-check' : 'cloud-arrow-up')}<span>${state.pending ? '正在保存任务，请稍候' : messages[state.status] || messages.connecting}${state.error ? `<br>${e(zh.errors[state.error] || zh.errors.TASKS_UNAVAILABLE)}` : ''}</span>${state.status === 'unconfigured' ? '<button data-action="settings">查看连接设置</button>' : ''}</div>${count ? `<div class="mode-strip"><span>浏览器中有 ${count} 项旧任务，可导入团队工作区。</span><button data-action="export-legacy-tasks">导出旧任务</button><button data-action="import-tasks"${taskWriteError() ? ' disabled' : ''}>导入旧任务</button></div>` : ''}</div>`;
}
