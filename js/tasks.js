import { getTasks, saveTask, deleteTask, isOverdue, getStorageError, getTaskState, taskWriteError } from './task-store.js';
import { taskConnectionStrip } from './task-connection.js';
import { labels, t, localize } from './i18n.js';
import { heading, icon, toast, today, downloadCsv, escapeHtml as e } from './utils.js';
import { taskTable, taskRows } from './task-table.js';
let filters = { search: '', category: '', status: '', priority: '' };
let pendingDelete;
export function setTaskFilters(next) { filters = { search: '', category: '', status: '', priority: '', ...next }; }
function filteredTasks() {
  return getTasks().filter(task => (!filters.search || `${task.title} ${task.owner}`.toLocaleLowerCase().includes(filters.search.toLocaleLowerCase())) && (!filters.category || task.category === filters.category) && (!filters.priority || task.priority === filters.priority) && (!filters.status || (filters.status === 'overdue' ? isOverdue(task) : task.status === filters.status)));
}
export function exportTasks(rows = filteredTasks()) {
  downloadCsv([['工作事项', '职能类别', '责任人', '截止日期', '优先级', '完成进度', '工作状态'].map(label => t(label)), ...rows.map(task => [task.title, labels.categories[task.category], task.owner, task.dueDate, labels.priorities[task.priority], `${task.progress}%`, labels.statuses[isOverdue(task) ? 'overdue' : task.status]])], `VN-HR-tasks-${today()}.csv`);
  toast(`已导出 ${rows.length} 项任务`);
}
export function renderTasks() {
  const rows = filteredTasks();
  const options = (dictionary, selected, all) => `<option value="">${all}</option>` + Object.entries(dictionary).map(([key, label]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${label}</option>`).join('');
  return heading('工作任务', '汇聚团队待办，清晰跟进每一项工作。', `<button class="btn btn-light" data-action="export-tasks">${icon('download')}导出 CSV</button><button class="btn btn-primary" data-action="new-task"${taskWriteError() ? ' disabled' : ''}>${icon('plus-lg')}新建任务</button>`) + taskConnectionStrip() + `${getStorageError() ? `<div class="mode-strip error">${e(getStorageError())}</div>` : ''}<section class="panel tasks-panel"><div class="filters"><div class="search-field">${icon('search')}<input type="search" class="form-control" id="task-search" placeholder="搜索工作事项或责任人" aria-label="搜索任务" value="${e(filters.search)}"></div><select class="form-select" id="task-filter-category" aria-label="职能类别">${options(labels.categories, filters.category, '全部职能')}</select><select class="form-select" id="task-filter-status" aria-label="工作状态">${options(labels.statuses, filters.status, '全部状态')}</select><select class="form-select" id="task-filter-priority" aria-label="优先级">${options(labels.priorities, filters.priority, '全部优先级')}</select><button class="filter-reset" id="reset-task-filters">重置</button></div>${taskTable(rows)}<div class="table-footer"><span id="task-result-count">显示 ${rows.length} 项 / 共 ${getTasks().length} 项任务</span><span>${getTaskState().mode === 'shared' ? '共享团队工作区' : '本地示例工作区'}</span></div></section>`;
}
export function bindTaskFilters() {
  const update = () => {
    const rows = filteredTasks();
    document.querySelector('#task-table-body').innerHTML = taskRows(rows);
    document.querySelector('#task-result-count').textContent = `显示 ${rows.length} 项 / 共 ${getTasks().length} 项任务`;
    localize(document.querySelector('#app-view'));
  };
  document.querySelector('#task-search')?.addEventListener('input', event => { filters.search = event.target.value; update(); });
  for (const field of ['category', 'status', 'priority']) document.querySelector(`#task-filter-${field}`)?.addEventListener('change', event => { filters[field] = event.target.value; update(); });
  document.querySelector('#reset-task-filters')?.addEventListener('click', () => {
    setTaskFilters({});
    document.querySelector('#task-search').value = '';
    for (const field of ['category', 'status', 'priority']) document.querySelector(`#task-filter-${field}`).value = '';
    update();
  });
}
export function openTask(id) {
  const blocked = taskWriteError();
  if (blocked) { toast(blocked); return; }
  const form = document.querySelector('#task-form');
  const task = id ? getTasks().find(item => item.id === id) : null;
  if (id && !task) return;
  form.reset();
  if (!form.elements.namedItem('revision')) {
    const revision = document.createElement('input'); revision.type = 'hidden'; revision.name = 'revision'; form.append(revision);
  }
  form.elements.revision.value = task?.revision || '';
  form.dataset.newTaskId = crypto.randomUUID();
  document.querySelector('#task-form .form-hint').textContent = getTaskState().mode === 'shared' ? '任务保存到团队数据库，其他在线成员会自动收到更新。' : '阶段一：任务仅保存在此浏览器，请使用示例或非敏感内容。';
  form.elements.id.value = task?.id || '';
  document.querySelector('#task-form-error').textContent = '';
  document.querySelector('#task-modal-title').textContent = task ? '编辑任务' : '新建任务';
  if (task) for (const [field, value] of Object.entries(task)) { if (form.elements.namedItem(field)) form.elements.namedItem(field).value = value; }
  else form.elements.dueDate.value = today();
  localize(document.querySelector('#task-modal'));
  window.bootstrap.Modal.getOrCreateInstance(document.querySelector('#task-modal')).show();
}
export function initTaskActions() {
  const form = document.querySelector('#task-form');
  document.querySelector('#task-modal').addEventListener('shown.bs.modal', () => form.elements.title.focus());
  form.elements.status.addEventListener('change', () => {
    const status = form.elements.status.value;
    if (status === 'done') form.elements.progress.value = 100;
    if (status === 'todo') form.elements.progress.value = 0;
    if (status === 'inprogress' && Number(form.elements.progress.value) === 100) form.elements.progress.value = 0;
  });
  form.elements.progress.addEventListener('input', () => {
    const progress = Number(form.elements.progress.value);
    form.elements.status.value = progress === 100 ? 'done' : progress > 0 ? 'inprogress' : 'todo';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.dataset.saving) return;
    form.dataset.saving = 'true';
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const result = await saveTask({ ...Object.fromEntries(new FormData(form)), clientId: form.dataset.newTaskId });
      if (result === false) return;
      window.bootstrap.Modal.getInstance(document.querySelector('#task-modal')).hide();
      toast('任务已保存');
    } catch (error) {
      document.querySelector('#task-form-error').textContent = error.message;
      localize(document.querySelector('#task-form-error'));
    } finally { delete form.dataset.saving; button.disabled = false; }
  });
  document.addEventListener('click', async event => {
    const edit = event.target.closest('[data-edit-task]');
    const complete = event.target.closest('[data-complete-task]');
    const remove = event.target.closest('[data-delete-task]');
    if (edit) openTask(edit.dataset.editTask);
    if (complete) {
      complete.disabled = true;
      try { const result = await saveTask({ ...getTasks().find(task => task.id === complete.dataset.completeTask), status: 'done', progress: 100 }); if (result !== false) toast('任务已完成，辛苦了！'); }
      catch (error) { toast(error.message); }
      finally { complete.disabled = false; }
    }
    if (remove) {
      const blocked = taskWriteError();
      if (blocked) { toast(blocked); return; }
      const task = getTasks().find(task => task.id === remove.dataset.deleteTask);
      if (!task) return;
      pendingDelete = { id: task.id, revision: task.revision };
      window.bootstrap.Modal.getOrCreateInstance(document.querySelector('#confirm-modal')).show();
    }
  });
  document.querySelector('#confirm-delete').addEventListener('click', async event => {
    if (!pendingDelete) return;
    event.currentTarget.disabled = true;
    try { const result = await deleteTask(pendingDelete.id, pendingDelete.revision); if (result !== false) toast('任务已删除'); }
    catch (error) { toast(error.message); }
    finally {
      document.querySelector('#confirm-delete').disabled = false;
      pendingDelete = null;
      window.bootstrap.Modal.getInstance(document.querySelector('#confirm-modal'))?.hide();
    }
  });
}
