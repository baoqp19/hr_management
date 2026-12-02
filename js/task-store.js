import { createMockTasks } from '../data/mock-data.js';
import { today } from './utils.js';
import { zh } from './i18n.js';
import { validateTask, validateRemoteTask, validateTaskList, validTaskId } from './task-model.js';
import { mutateTask } from './api.js';
import { TaskRealtimeClient } from './task-realtime.js';
export { validateTask } from './task-model.js';
const KEY = 'vnhr.demo.tasks.v1';
let tasks = [];
let storageError = '';
let realtime;
let generation = 0;
let snapshotSequence = 0;
let taskConfig = { mode: 'demo' };
let state = { mode: 'local', status: 'local', pending: 0, error: null };
const emitTasks = () => window.dispatchEvent(new CustomEvent('tasks-changed'));
function setState(next) {
  const previous = JSON.stringify(state);
  state = { ...state, ...next };
  if (JSON.stringify(state) !== previous) window.dispatchEvent(new CustomEvent('tasks-status-changed'));
}
export const getTaskState = () => ({ ...state });
export function taskWriteError() {
  if (state.mode === 'local') return storageError;
  if (state.pending) return '正在保存任务，请稍候';
  if (state.status === 'unconfigured') return zh.errors.TASKS_NOT_CONFIGURED;
  if (state.status === 'signed-out') return zh.errors.SIGN_IN_REQUIRED;
  if (state.status !== 'connected') return '任务连接尚未就绪，请等待重新连接后重试';
  return '';
}
export function configureTasks(config) {
  realtime?.stop(); generation++;
  taskConfig = config; tasks = []; storageError = ''; snapshotSequence = 0;
  state = { mode: config.mode === 'demo' ? 'local' : 'shared', status: config.mode === 'demo' ? 'local' : config.tasksConfigured ? 'signed-out' : 'unconfigured', pending: 0, error: null };
  if (state.mode === 'local') loadTasks();
}
export function startTaskSync() {
  if (state.mode === 'local' || realtime?.running) return;
  if (!taskConfig.tasksConfigured) { setState({ status: 'unconfigured' }); return; }
  const active = generation;
  realtime = new TaskRealtimeClient({
    onSnapshot(rows) {
      if (active !== generation) return;
      snapshotSequence++;
      if (JSON.stringify(tasks) !== JSON.stringify(rows)) { tasks = rows; emitTasks(); }
    },
    onStatus(status, error = null) { if (active === generation) setState({ status, error }); },
    onAuthError(code) { if (active === generation) window.dispatchEvent(new CustomEvent('tasks-auth-expired', { detail: { code } })); },
  });
  realtime.start();
}
export function stopTaskSync(clear = true) {
  realtime?.stop(); generation++;
  if (state.mode === 'local') return;
  if (clear) { tasks = []; emitTasks(); }
  setState({ status: clear ? taskConfig.tasksConfigured ? 'signed-out' : 'unconfigured' : 'connecting', pending: 0, error: null });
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
  emitTasks();
}
export function saveTask(input) {
  const data = validateTask(input);
  if (state.mode === 'shared') return saveRemoteTask(input, data);
  const previous = tasks.find(task => task.id === input.id);
  if (input.id && !previous) throw new Error('此任务已不存在，请刷新后重试');
  const task = { ...previous, ...data, id: previous?.id || crypto.randomUUID(), createdAt: previous?.createdAt || today(), completedAt: data.status === 'done' ? previous?.completedAt || today() : null };
  commit(previous ? tasks.map(item => item.id === task.id ? task : item) : [...tasks, task]);
  return task;
}
export function deleteTask(id, revision) {
  if (state.mode === 'shared') return remoteMutation('DELETE', { id, revision: revision || tasks.find(task => task.id === id)?.revision });
  commit(tasks.filter(task => task.id !== id));
  return true;
}
function saveRemoteTask(input, data) {
  return remoteMutation(input.id ? 'PUT' : 'POST', { ...data, id: input.id || input.clientId || crypto.randomUUID(), revision: input.revision });
}
async function remoteMutation(method, input) {
  const blocked = taskWriteError();
  if (blocked) throw new Error(blocked);
  const active = generation;
  const sequence = snapshotSequence;
  setState({ pending: state.pending + 1 });
  try {
    const result = await mutateTask(method, input);
    if (active !== generation) return false;
    const current = tasks.find(task => task.id === input.id);
    if (method === 'DELETE') {
      if (result.id !== input.id) throw new Error('INVALID_TASK_DATA');
      if (current?.revision === input.revision) { tasks = tasks.filter(task => task.id !== input.id); emitTasks(); }
    } else {
      const task = validateRemoteTask(result.task);
      if (task.id !== input.id) throw new Error('INVALID_TASK_DATA');
      // A push may have already delivered a newer edit. Never overwrite it with
      // an older HTTP acknowledgement arriving afterwards.
      if ((!current && sequence === snapshotSequence) || (current && current.revision === input.revision)) {
        tasks = validateTaskList([...tasks.filter(item => item.id !== task.id), task]); emitTasks();
      }
    }
    return result;
  } catch (error) {
    if (active !== generation) return false;
    if ([401, 403].includes(error.status)) {
      window.dispatchEvent(new CustomEvent('tasks-auth-expired', { detail: { code: error.code } }));
      if (active !== generation) return false;
    }
    throw new Error(zh.errors[error.code || error.message] || zh.errors.TASKS_UNAVAILABLE);
  } finally { if (active === generation) setState({ pending: Math.max(0, state.pending - 1) }); }
}
export function legacyTasks() {
  if (state.mode !== 'shared') return [];
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) || '[]');
    const imported = JSON.parse(localStorage.getItem(`${KEY}.imported`) || '[]');
    if (!Array.isArray(rows) || !Array.isArray(imported)) return [];
    return rows.filter(task => validTaskId(task.id) && task.id.length <= 93 && !imported.includes(task.id)).map(task => ({ ...validateTask(task), id: task.id }));
  } catch { return []; }
}
export async function importLegacyTasks() {
  const rows = legacyTasks();
  let count = 0;
  for (const row of rows) {
    const id = `legacy_${row.id}`;
    if (!tasks.some(task => task.id === id)) {
      const result = await remoteMutation('POST', { ...validateTask(row), id });
      if (result === false) return count;
    }
    // The original browser records remain intact as a backup.
    try {
      const imported = JSON.parse(localStorage.getItem(`${KEY}.imported`) || '[]');
      localStorage.setItem(`${KEY}.imported`, JSON.stringify([...new Set([...imported, row.id])]));
    } catch { /* Deterministic IDs also prevent duplicate imports. */ }
    count++;
  }
  window.dispatchEvent(new CustomEvent('tasks-status-changed'));
  return count;
}
export const isOverdue = task => task.status !== 'done' && task.dueDate < today();
export function taskStats(rows = tasks) {
  const done = rows.filter(task => task.status === 'done').length;
  return { total: rows.length, done, inprogress: rows.filter(task => task.status === 'inprogress').length, todo: rows.filter(task => task.status === 'todo').length, overdue: rows.filter(isOverdue).length, completion: rows.length ? done / rows.length : 0 };
}
