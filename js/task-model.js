const categories = ['recruitment', 'training', 'relations', 'operations'];
const priorities = ['high', 'medium', 'low'];
export const validTaskId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '2000-01-01' && value <= '2100-12-31' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function validateTask(input) {
  const title = String(input.title || '').trim();
  const owner = String(input.owner || '').trim();
  const progress = Number(input.progress);
  const dueDate = String(input.dueDate || '');
  if (!title || title.length > 160 || !owner || owner.length > 60) throw new Error('请填写有效的工作事项与责任人');
  if (!categories.includes(input.category) || !priorities.includes(input.priority) || !['todo', 'inprogress', 'done'].includes(input.status)) throw new Error('请选择有效的类别、状态与优先级');
  if (!validDate(dueDate)) throw new Error('请填写有效的截止日期');
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new Error('完成进度必须是 0–100 的整数');
  const status = input.status === 'done' || progress === 100 ? 'done' : progress > 0 ? 'inprogress' : input.status;
  return { title, owner, dueDate, category: input.category, priority: input.priority, status, progress: status === 'done' ? 100 : progress };
}
export function validateRemoteTask(value) {
  const completedAt = value?.completedAt ?? null;
  if (!value || !validTaskId(value.id) || !validTaskId(value.revision) || !validDate(value.createdAt)
      || (completedAt !== null && !validDate(completedAt)) || !Number.isFinite(Date.parse(value.updatedAt))) throw new Error('INVALID_TASK_DATA');
  return { ...validateTask(value), id: value.id, revision: value.revision, createdAt: value.createdAt, completedAt, updatedAt: value.updatedAt };
}
export function validateTaskList(rows) {
  if (!Array.isArray(rows) || rows.length > 10000) throw new Error('INVALID_TASK_DATA');
  const tasks = rows.map(validateRemoteTask);
  if (new Set(tasks.map(task => task.id)).size !== tasks.length) throw new Error('INVALID_TASK_DATA');
  return tasks.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
