import { randomUUID } from 'node:crypto';
import { requireUser, HttpError } from './auth.js';
import { taskDatabaseUrl, databaseAccessToken } from './task-database.js';
import { validateStaffingPeriod, validateStaffingList } from '../js/staffing-model.js';

export function createStaffingDatabase(env = process.env, dependencies = {}) {
  const origin = taskDatabaseUrl(env);
  const getToken = dependencies.accessToken || (() => databaseAccessToken(env));
  const request = dependencies.fetch || fetch;
  async function call(id, options = {}) {
    if (id && !/^(?:month-20\d{2}-\d{2}-01|week-20\d{2}-\d{2}-\d{2})$/.test(id)) throw new HttpError(400, 'INVALID_STAFFING');
    const response = await request(`${origin}/vnhr/staffingPeriods${id ? `/${id}` : ''}.json`, {
      ...options, headers: { Authorization: `Bearer ${await getToken()}`, ...options.headers },
      signal: AbortSignal.timeout(15000), redirect: 'error',
    });
    if (response.status === 412) throw new HttpError(409, 'STAFFING_CONFLICT');
    if (!response.ok) throw new HttpError(503, 'STAFFING_UNAVAILABLE');
    return response;
  }
  return {
    async list() { return (await call('')).json(); },
    async get(id) {
      const response = await call(id, { headers: { 'X-Firebase-ETag': 'true' } });
      const period = await response.json();
      const etag = response.headers.get('etag');
      if (!etag || (period && period.id !== id)) throw new HttpError(503, 'STAFFING_UNAVAILABLE');
      return { period: period === null ? null : validateStaffingPeriod(period, { remote: true }), etag };
    },
    async put(period, etag) {
      await call(period.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(period) });
    },
  };
}

async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'INVALID_STAFFING');
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > 8192) throw new HttpError(413, 'INVALID_STAFFING');
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  try {
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body));
    if (Buffer.byteLength(JSON.stringify(body)) > 8192) throw new Error();
    return validateStaffingPeriod(body);
  } catch { throw new HttpError(400, 'INVALID_STAFFING'); }
}

export function createStaffingHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    if (!['GET', 'PUT'].includes(req.method)) { res.setHeader('Allow', 'GET, PUT'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    try {
      const env = dependencies.env || process.env;
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req, env);
      const database = dependencies.database || createStaffingDatabase(env);
      if (req.method === 'GET') return res.status(200).json({ periods: validateStaffingList(await database.list()) });
      const input = await jsonBody(req);
      const previous = await database.get(input.id);
      if ((previous.period?.revision || null) !== input.revision) throw new HttpError(409, 'STAFFING_CONFLICT');
      const period = validateStaffingPeriod({ ...input, revision: randomUUID(), updatedAt: new Date((dependencies.now || Date.now)()).toISOString() }, { remote: true });
      await database.put(period, previous.etag);
      return res.status(previous.period ? 200 : 201).json({ period });
    } catch (error) {
      const failure = error instanceof HttpError ? error : new HttpError(503, 'STAFFING_UNAVAILABLE');
      return res.status(failure.status).json({ code: failure.code });
    }
  };
}
