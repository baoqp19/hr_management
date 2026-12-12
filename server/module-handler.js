import { randomUUID } from 'node:crypto';
import { requireUser, HttpError } from './auth.js';
import { taskDatabaseUrl, databaseAccessToken } from './task-database.js';
import { validateModuleEntry, validateModuleEntries, validateModuleDeletion, validModuleId } from '../js/module-model.js';
import { maxModuleBodyBytes } from '../js/module-photos.js';

function databaseEntries(value) {
  if (value === null) return [];
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('INVALID_MODULE_ENTRY');
  for (const [id, entry] of Object.entries(value)) if (entry?.id !== id) throw new Error('INVALID_MODULE_ENTRY');
  return validateModuleEntries(Object.values(value));
}

export function createModuleDatabase(env = process.env, dependencies = {}) {
  const origin = taskDatabaseUrl(env);
  const token = dependencies.accessToken || (() => databaseAccessToken(env));
  const request = dependencies.fetch || fetch;
  async function call(id, options = {}) {
    if (id && !validModuleId(id)) throw new HttpError(400, 'INVALID_MODULE_ENTRY');
    const response = await request(`${origin}/vnhr/moduleEntries${id ? `/${id}` : ''}.json`, {
      ...options, headers:{ Authorization:`Bearer ${await token()}`, ...options.headers },
      signal:AbortSignal.timeout(15000), redirect:'error',
    });
    if (response.status === 412) throw new HttpError(409, 'MODULE_CONFLICT');
    if (!response.ok) throw new HttpError(503, 'MODULE_UNAVAILABLE');
    return response;
  }
  return {
    async list() { return databaseEntries(await (await call('')).json()); },
    async get(id) {
      const response = await call(id, {headers:{'X-Firebase-ETag':'true'}});
      const value = await response.json();
      const etag = response.headers.get('etag');
      if (!etag || (value && value.id !== id)) throw new Error('INVALID_MODULE_ENTRY');
      return { entry:value === null ? null : validateModuleEntry(value, {remote:true}), etag };
    },
    async put(entry, etag) {
      await call(entry.id, {method:'PUT', headers:{'Content-Type':'application/json', 'If-Match':etag}, body:JSON.stringify(entry)});
    },
    async remove(id, etag) {
      await call(id, {method:'DELETE', headers:{'If-Match':etag}});
    },
  };
}

async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'INVALID_MODULE_ENTRY');
  let body = req.body;
  if (body === undefined) {
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > maxModuleBodyBytes) throw new HttpError(413, 'MODULE_PHOTOS_TOO_LARGE');
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  try {
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body));
    if (Buffer.byteLength(JSON.stringify(body)) > maxModuleBodyBytes) throw new HttpError(413, 'MODULE_PHOTOS_TOO_LARGE');
    return req.method === 'DELETE' ? validateModuleDeletion(body) : validateModuleEntry(body);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, error.message === 'INVALID_MODULE_PHOTOS' ? 'INVALID_MODULE_PHOTOS' : 'INVALID_MODULE_ENTRY');
  }
}

export function createModuleHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    if (!['GET', 'PUT', 'DELETE'].includes(req.method)) { res.setHeader('Allow', 'GET, PUT, DELETE'); return res.status(405).json({code:'METHOD_NOT_ALLOWED'}); }
    try {
      const env = dependencies.env || process.env;
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req, env);
      const database = dependencies.database || createModuleDatabase(env);
      if (req.method === 'GET') return res.status(200).json({entries:validateModuleEntries(await database.list())});
      const input = await jsonBody(req);
      const previous = await database.get(input.id);
      if ((previous.entry?.revision || null) !== input.revision
        || (previous.entry && previous.entry.module !== input.module)) throw new HttpError(409, 'MODULE_CONFLICT');
      if (req.method === 'DELETE') {
        await database.remove(input.id, previous.etag);
        return res.status(200).json({id:input.id});
      }
      const entry = validateModuleEntry({...input, revision:randomUUID(), updatedAt:new Date((dependencies.now || Date.now)()).toISOString()}, {remote:true});
      await database.put(entry, previous.etag);
      return res.status(previous.entry ? 200 : 201).json({entry});
    } catch (error) {
      const failure = error instanceof HttpError ? error : new HttpError(503, 'MODULE_UNAVAILABLE');
      return res.status(failure.status).json({code:failure.code});
    }
  };
}
