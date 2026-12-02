import { HttpError } from './auth.js';
import { authorizeTasks, databaseTasks, taskError } from './task-handler.js';
import { readEventStream } from '../js/event-stream.js';
import { validTaskId } from '../js/task-model.js';

const taskFields = new Set(['id', 'title', 'owner', 'category', 'priority', 'status', 'progress', 'dueDate', 'createdAt', 'completedAt', 'revision', 'updatedAt']);
export function applyDatabaseEvent(current, event, value) {
  if (!['put', 'patch'].includes(event) || typeof value?.path !== 'string' || !value.path.startsWith('/')) throw new HttpError(503, 'INVALID_TASK_DATA');
  let next = structuredClone(current || {});
  function put(path, data) {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) { next = data === null ? {} : data; return; }
    if (parts.length > 2 || !validTaskId(parts[0]) || (parts.length === 2 && !taskFields.has(parts[1]))) throw new HttpError(503, 'INVALID_TASK_DATA');
    if (parts.length === 1) {
      if (data === null) delete next[parts[0]];
      else Object.defineProperty(next, parts[0], { value: data, enumerable: true, configurable: true, writable: true });
    } else {
      if (!next[parts[0]]) throw new HttpError(503, 'INVALID_TASK_DATA');
      // Firebase represents null fields by removing them.
      next[parts[0]][parts[1]] = data;
    }
  }
  if (event === 'put') put(value.path, value.data);
  else {
    if (!value.data || typeof value.data !== 'object' || Array.isArray(value.data)) throw new HttpError(503, 'INVALID_TASK_DATA');
    for (const [key, data] of Object.entries(value.data)) put(`${value.path}/${key}`, data);
  }
  // Firebase omits null object properties, including completedAt.
  for (const task of Object.values(next)) if (task && !Object.hasOwn(task, 'completedAt')) task.completedAt = null;
  databaseTasks(next);
  return next;
}
export function createTaskStreamHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, no-transform');
    res.setHeader('Vary', 'Authorization, Cookie');
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    const controller = new AbortController();
    let rotation = false;
    let heartbeat;
    const deadline = setTimeout(() => { rotation = true; controller.abort(); }, dependencies.durationMs || 25000);
    const disconnect = () => controller.abort();
    res.on('close', disconnect);
    const send = (event, data) => { if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    try {
      const database = await authorizeTasks(req, dependencies);
      const body = await database.stream(controller.signal);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('X-Accel-Buffering', 'no');
      res.statusCode = 200;
      res.flushHeaders?.();
      heartbeat = setInterval(() => { if (!res.destroyed && !res.writableEnded) res.write(': heartbeat\n\n'); }, 8000);
      let state = {};
      await readEventStream(body, (event, data) => {
        if (controller.signal.aborted) return;
        if (event === 'keep-alive') return;
        if (event === 'cancel' || event === 'auth_revoked') throw new HttpError(503, 'TASKS_PERMISSION_DENIED');
        state = applyDatabaseEvent(state, event, data);
        send('snapshot', { tasks: databaseTasks(state) });
      });
      send('reconnect', {});
    } catch (error) {
      if (rotation) {
        if (res.headersSent) send('reconnect', {});
        else if (!res.destroyed) res.status(503).json({ code: 'TASKS_UNAVAILABLE' });
      } else if (!controller.signal.aborted) {
        const failure = taskError(error);
        if (res.headersSent) send('failure', { code: failure.code });
        else if (!res.destroyed) res.status(failure.status).json({ code: failure.code });
      }
    } finally {
      clearTimeout(deadline); clearInterval(heartbeat); controller.abort();
      res.off('close', disconnect);
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  };
}
