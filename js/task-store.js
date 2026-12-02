import { createMockTasks } from '../data/mock-data.js';
import { today } from './utils.js';
import { zh } from './i18n.js';
const KEY = 'vnhr.demo.tasks.v1';
let tasks = [];
let storageError = '';
export function validateTask(input) {
  const title = String(input.title || '').trim();
  const owner = String(input.owner || '').trim();
  const progress = Number(input.progress);
  const dueDate = String(input.dueDate || '');
  if (!title || title.length > 160 || !owner || owner.length > 60) throw new Error('请填写有效的工作事项与责任人');
  if (!Object.hasOwn(zh.categories, input.category) || !Object.hasOwn(zh.priorities, input.priority) || !['todo', 'inprogress', 'done'].includes(input.status)) throw new Error('请选择有效的类别、状态与优先级');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate < '2000-01-01' || dueDate > '2100-12-31' || Number.isNaN(Date.parse(dueDate)) || new Date(dueDate).toISOString().slice(0, 10) !== dueDate) throw new Error('请填写有效的截止日期');
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new Error('完成进度必须是 0–100 的整数');
  const status = input.status === 'done' || progress === 100 ? 'done' : progress > 0 ? 'inprogress' : input.status;
  return { title, owner, dueDate, category: input.category, priority: input.priority, status, progress: status === 'done' ? 100 : progress };
}
export function loadTasks() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) {
      tasks = createMockTasks();
      localStorage.setItem(KEY, JSON.stringify(tasks));
    } else {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || new Set(parsed.map(task => task.id)).size !== parsed.length) throw new Error();
      tasks = parsed.map(task => {
        if (typeof task.id !== 'string' || !task.id) throw new Error();
        return { ...task, ...validateTask(task) };
      });
    }
  } catch { storageError = '浏览器任务存储不可用或数据损坏。为保护已有内容，写入已暂停；请检查浏览器存储设置。'; }
  return tasks;
}
export const getTasks = () => [...tasks];
export const getStorageError = () => storageError;
function commit(next) {
  if (storageError) throw new Error(storageError);
  try { localStorage.setItem(KEY, JSON.stringify(next)); }
  catch { throw new Error('无法保存，浏览器存储空间不足或已禁用'); }
  tasks = next;
  window.dispatchEvent(new CustomEvent('tasks-changed'));
}
export function saveTask(input) {
  const data = validateTask(input);
  const previous = tasks.find(task => task.id === input.id);
  if (input.id && !previous) throw new Error('此任务已不存在，请刷新后重试');
  const task = { ...previous, ...data, id: previous?.id || crypto.randomUUID(), createdAt: previous?.createdAt || today(), completedAt: data.status === 'done' ? previous?.completedAt || today() : null };
  commit(previous ? tasks.map(item => item.id === task.id ? task : item) : [...tasks, task]);
}
export function deleteTask(id) { commit(tasks.filter(task => task.id !== id)); }
export const isOverdue = task => task.status !== 'done' && task.dueDate < today();
export function taskStats(rows = tasks) {
  const done = rows.filter(task => task.status === 'done').length;
  return { total: rows.length, done, inprogress: rows.filter(task => task.status === 'inprogress').length, todo: rows.filter(task => task.status === 'todo').length, overdue: rows.filter(isOverdue).length, completion: rows.length ? done / rows.length : 0 };
}
