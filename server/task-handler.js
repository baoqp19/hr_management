import { randomUUID } from 'node:crypto';
import { requireUser, HttpError } from './auth.js';
import { createTaskDatabase } from './task-database.js';
import { validateTask, validateRemoteTask, validTaskId, validateTaskList } from '../js/task-model.js';

export function databaseTasks(value) {
  if (value === null) return [];
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new HttpError(503, 'INVALID_TASK_DATA');
  for (const [id, task] of Object.entries(value)) if (!validTaskId(id) || task?.id !== id) throw new HttpError(503, 'INVALID_TASK_DATA');
  try { return validateTaskList(Object.values(value)); }
  catch { throw new HttpError(503, 'INVALID_TASK_DATA'); }
}
export function taskError(error) {
  return error instanceof HttpError ? error : new HttpError(503, 'TASKS_UNAVAILABLE');
}
export async function authorizeTasks(req, dependencies) {
  const env = dependencies.env || process.env;
  if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
  await (dependencies.requireUser || requireUser)(req, env);
  return dependencies.database || createTaskDatabase(env);
}
async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'INVALID_TASK');
  let body = req.body;
  if (body === undefined) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > 16384) throw new HttpError(413, 'INVALID_TASK');
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8');
  }
  try {
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body));
    if (!body || Array.isArray(body) || typeof body !== 'object' || Buffer.byteLength(JSON.stringify(body)) > 16384) throw new Error();
    return body;
  } catch { throw new HttpError(400, 'INVALID_TASK'); }
}
export function createTaskHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie');
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) { res.setHeader('Allow', 'GET, POST, PUT, DELETE'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    try {
      const database = await authorizeTasks(req, dependencies);
      if (req.method === 'GET') return res.status(200).json({ tasks: databaseTasks(await database.list()) });
      const body = await jsonBody(req);
      if (!validTaskId(body.id)) throw new HttpError(400, 'INVALID_TASK');
      let data;
      if (req.method !== 'DELETE') {
        try { data = validateTask(body); }
        catch { throw new HttpError(400, 'INVALID_TASK'); }
      }
      const previous = await database.get(body.id);
      if (req.method === 'POST') {
        if (previous.task) {
          if (Object.entries(data).every(([key, value]) => previous.task[key] === value)) return res.status(200).json({ task: previous.task });
          throw new HttpError(409, 'TASK_CONFLICT');
        }
      } else {
        if (!previous.task) throw new HttpError(404, 'TASK_NOT_FOUND');
        if (!body.revision || body.revision !== previous.task.revision) throw new HttpError(409, 'TASK_CONFLICT');
      }
      if (req.method === 'DELETE') {
        await database.remove(body.id, previous.etag);
        return res.status(200).json({ id: body.id });
      }
      const now = new Date((dependencies.now || Date.now)());
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
      const task = validateRemoteTask({ ...data, id: body.id, revision: randomUUID(), createdAt: previous.task?.createdAt || day, updatedAt: now.toISOString(), completedAt: data.status === 'done' ? previous.task?.completedAt || day : null });
      await database.put(task, previous.etag);
      return res.status(req.method === 'POST' ? 201 : 200).json({ task });
    } catch (error) {
      const failure = taskError(error);
      return res.status(failure.status).json({ code: failure.code });
    }
  };
}
