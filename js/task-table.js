import { labels } from './i18n.js';
import { escapeHtml as e, icon, dateLabel } from './utils.js';
import { isOverdue } from './task-store.js';
const categoryColors = { recruitment: 'blue', training: 'purple', relations: 'green', operations: 'orange' };
export function taskRows(rows) {
  if (!rows.length) return '<tr><td colspan="8" class="text-center py-5 text-secondary">暂无符合条件的任务</td></tr>';
  return rows.map(task => {
    const overdue = isOverdue(task);
    const state = overdue ? 'overdue' : task.status;
    const color = { done: 'green', inprogress: 'blue', overdue: 'red', todo: 'grey' }[state];
    const id = e(task.id);
    return `<tr><td class="task-name"><span data-user-content>${e(task.title)}</span><small>${e(task.id.startsWith('sample-') ? `HR-${task.id.slice(7).padStart(3, '0')}` : `HR-${task.id.slice(0, 6)}`)}</small></td><td><span class="tag ${categoryColors[task.category]}" data-task-category>${labels.categories[task.category]}</span></td><td><span class="owner-cell" data-user-content><span class="avatar">${e(task.owner.slice(0, 1))}</span>${e(task.owner)}</span></td><td class="${overdue ? 'date-overdue' : 'date-cell'}">${dateLabel(task.dueDate)}</td><td><span class="priority-label"><span class="priority-mark ${task.priority}"></span>${labels.priorities[task.priority]}</span></td><td><div class="progress-cell"><div class="progress" role="progressbar" aria-label="${e(task.title)}完成进度" aria-valuenow="${task.progress}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar ${task.status === 'done' ? 'done' : ''}" style="width:${task.progress}%"></div></div><span>${task.progress}%</span></div></td><td><span class="tag ${color}" data-task-status="${e(state)}">${labels.statuses[state]}</span></td><td><div class="task-actions"><button class="icon-button" data-edit-task="${id}" aria-label="编辑 ${e(task.title)}" title="编辑">${icon('pencil-square')}</button>${task.status !== 'done' ? `<button class="icon-button" data-complete-task="${id}" aria-label="完成 ${e(task.title)}" title="标记完成">${icon('check2')}</button>` : ''}<button class="icon-button delete" data-delete-task="${id}" aria-label="删除 ${e(task.title)}" title="删除">${icon('trash3')}</button></div></td></tr>`;
  }).join('');
}
export function taskTable(rows, id = 'task-table-body') {
  return `<div class="table-responsive"><table class="table"><caption class="visually-hidden">人力资源工作任务列表</caption><thead><tr>${['工作事项', '职能类别', '责任人', '截止日期', '优先级', '完成进度', '工作状态', '操作'].map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody id="${id}">${taskRows(rows)}</tbody></table></div>`;
}
