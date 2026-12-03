import { GoogleAuth } from 'google-auth-library';
import { HttpError } from './auth.js';
import { validateRemoteTask, validTaskId } from '../js/task-model.js';
let clientPromise;
let clientIdentity;
export function taskDatabaseUrl(env = process.env) {
  try {
    const url = new URL(env.TASKS_DATABASE_URL);
    if (url.protocol !== 'https:' || !/^[a-z0-9.-]+\.(?:firebaseio\.com|firebasedatabase\.app)$/.test(url.hostname)
        || url.username || url.password || url.port || url.search || url.hash || url.pathname !== '/') throw new Error();
    return url.origin;
  } catch { throw new HttpError(503, 'TASKS_NOT_CONFIGURED'); }
}
export function tasksConfigured(env = process.env) {
  try { taskDatabaseUrl(env); return Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY); }
  catch { return false; }
}
export async function databaseAccessToken(env) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_PRIVATE_KEY) throw new HttpError(503, 'TASKS_NOT_CONFIGURED');
  const identity = `${env.GOOGLE_SERVICE_ACCOUNT_EMAIL}:${env.GOOGLE_PRIVATE_KEY}`;
  if (!clientPromise || clientIdentity !== identity) {
    clientIdentity = identity;
    clientPromise = new GoogleAuth({
      credentials: { client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, private_key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') },
      scopes: ['https://www.googleapis.com/auth/firebase.database', 'https://www.googleapis.com/auth/userinfo.email'],
      clientOptions: { transporterOptions: { timeout: 10000 } },
    }).getClient().catch(error => { clientPromise = null; throw error; });
  }
  const token = await (await clientPromise).getAccessToken();
  if (!token.token) throw new HttpError(503, 'TASKS_UNAVAILABLE');
  return token.token;
}
export function createTaskDatabase(env = process.env, dependencies = {}) {
  const origin = taskDatabaseUrl(env);
  const getToken = dependencies.accessToken || (() => databaseAccessToken(env));
  const request = dependencies.fetch || fetch;
  async function call(id = '', options = {}) {
    if (id && !validTaskId(id)) throw new HttpError(400, 'INVALID_TASK');
    const token = await getToken();
    const response = await request(`${origin}/vnhr/tasks${id ? `/${id}` : ''}.json`, {
      ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers },
      signal: options.signal || AbortSignal.timeout(15000), redirect: 'error',
    });
    if (response.status === 412) throw new HttpError(409, 'TASK_CONFLICT');
    if ([401, 403].includes(response.status)) throw new HttpError(503, 'TASKS_PERMISSION_DENIED');
    if (!response.ok) throw new HttpError(503, 'TASKS_UNAVAILABLE');
    return response;
  }
  return {
    async get(id) {
      const response = await call(id, { headers: { 'X-Firebase-ETag': 'true' } });
      const value = await response.json();
      const etag = response.headers.get('etag');
      if (!etag) throw new HttpError(503, 'TASKS_UNAVAILABLE');
      const task = value === null ? null : validateRemoteTask(value);
      if (task && task.id !== id) throw new HttpError(503, 'INVALID_TASK_DATA');
      return { task, etag };
    },
    async list() { return (await call()).json(); },
    async put(task, etag) { await call(task.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(task) }); },
    async remove(id, etag) { await call(id, { method: 'DELETE', headers: { 'If-Match': etag } }); },
    // Firebase can redirect streaming requests to the database shard. The access
    // token stays server-side; the browser only receives validated task records.
    async stream(signal) {
      const token = await getToken();
      return callStream(request, `${origin}/vnhr/tasks.json?access_token=${encodeURIComponent(token)}`, signal);
    },
  };
}
async function callStream(request, url, signal) {
  const response = await request(url, { headers: { Accept: 'text/event-stream' }, signal, redirect: 'follow' });
  if ([401, 403].includes(response.status)) throw new HttpError(503, 'TASKS_PERMISSION_DENIED');
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) throw new HttpError(503, 'TASKS_UNAVAILABLE');
  return response.body;
}
