import { appConfig } from '../config/app.config.js';
export class ApiError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}
let token = null;
export const setToken = value => { token = value; };
export const hasToken = () => Boolean(token);
export async function verifySession(credential) {
  const session = await fetchJson('/api/session', { Authorization: `Bearer ${credential}` });
  if (typeof session?.email !== 'string' || !session.email) throw new ApiError('INVALID_RESPONSE');
  return session;
}
async function fetchJson(url, headers = {}, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), appConfig.requestTimeoutMs);
  try {
    const response = await fetch(url, { ...options, headers, signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
    let body;
    try { body = await response.json(); }
    catch { throw new ApiError(response.ok ? 'INVALID_RESPONSE' : 'NETWORK', response.status); }
    if (!response.ok) throw new ApiError(body.code || 'NETWORK', response.status);
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
  } finally { clearTimeout(timer); }
}
export async function getRuntimeConfig() {
  try {
    const config = await fetchJson('/api/config');
    if (!['demo', 'live'].includes(config.mode)) throw new ApiError('INVALID_RESPONSE');
    return config;
  } catch (error) {
    // Only an explicit 404 on local static hosting enables the labeled Live Server demo.
    if (error.status === 404 && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return { mode: 'demo', standalone: true };
    throw error;
  }
}
export function validateResponse(data, module) {
  if (data?.source !== 'google-sheets' || data.module !== module || !Array.isArray(data.records) || !Number.isFinite(Date.parse(data.syncedAt))) throw new ApiError('INVALID_RESPONSE');
  for (const row of data.records) {
    if (!row || typeof row.group !== 'string' || !['snapshot', 'daily', 'weekly'].includes(row.rowType) || typeof row.isTotal !== 'boolean') throw new ApiError('INVALID_RESPONSE');
    for (const field of ['budget', 'active', 'demand', 'newHires', 'hired', 'pending', 'achievement']) if (row[field] !== null && row[field] !== undefined && (typeof row[field] !== 'number' || !Number.isFinite(row[field]) || row[field] < 0)) throw new ApiError('INVALID_RESPONSE');
  }
  return data;
}
export async function fetchRecruitment(module) {
  if (!token) throw new ApiError('SIGN_IN_REQUIRED', 401);
  return validateResponse(await fetchJson(`/api/${module}`, { Authorization: `Bearer ${token}` }), module);
}
export async function mutateTask(method, task) {
  if (!token) throw new ApiError('SIGN_IN_REQUIRED', 401);
  return fetchJson('/api/tasks', { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, { method, body: JSON.stringify(task) });
}
export async function openTaskStream(signal) {
  if (!token) throw new ApiError('SIGN_IN_REQUIRED', 401);
  let response;
  try { response = await fetch('/api/tasks-stream', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal, cache: 'no-store', credentials: 'same-origin' }); }
  catch (error) { if (signal.aborted) throw error; throw new ApiError('NETWORK'); }
  if (!response.ok) {
    let code = 'TASKS_UNAVAILABLE';
    try { code = (await response.json()).code || code; } catch { /* Keep sanitized fallback. */ }
    throw new ApiError(code, response.status);
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) throw new ApiError('INVALID_RESPONSE');
  return response.body;
}
