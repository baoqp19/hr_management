import { randomUUID } from 'node:crypto';
import { requireUser, HttpError } from './auth.js';
import { taskDatabaseUrl, databaseAccessToken } from './task-database.js';
import { validateTrainingPlan } from '../js/training-plan-model.js';

export function createTrainingPlanDatabase(env = process.env, dependencies = {}) {
  const origin = taskDatabaseUrl(env);
  const token = dependencies.accessToken || (() => databaseAccessToken(env));
  const request = dependencies.fetch || fetch;
  async function call(options = {}) {
    const response = await request(`${origin}/vnhr/trainingPlans/2027.json`, {
      ...options, headers:{Authorization:`Bearer ${await token()}`, ...options.headers},
      signal:AbortSignal.timeout(15000), redirect:'error',
    });
    if (response.status === 412) throw new HttpError(409, 'TRAINING_PLAN_CONFLICT');
    if (!response.ok) throw new HttpError(503, 'TRAINING_PLAN_UNAVAILABLE');
    return response;
  }
  return {
    async get() {
      const response = await call({headers:{'X-Firebase-ETag':'true'}});
      const value = await response.json(); const etag = response.headers.get('etag');
      if (!etag) throw new HttpError(503, 'TRAINING_PLAN_UNAVAILABLE');
      return { record:value === null ? null : validateTrainingPlan(value, {remote:true}), etag };
    },
    async put(record, etag) {
      await call({method:'PUT', headers:{'Content-Type':'application/json', 'If-Match':etag}, body:JSON.stringify(record)});
    },
  };
}

async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'INVALID_TRAINING_PLAN');
  let body = req.body;
  if (body === undefined) {
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > 524288) throw new HttpError(413, 'INVALID_TRAINING_PLAN');
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  if ((typeof body === 'string' || Buffer.isBuffer(body)) && Buffer.byteLength(body) > 524288) throw new HttpError(413, 'INVALID_TRAINING_PLAN');
  try {
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body));
    if (Buffer.byteLength(JSON.stringify(body)) > 524288) throw new HttpError(413, 'INVALID_TRAINING_PLAN');
    return validateTrainingPlan(body);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_TRAINING_PLAN');
  }
}

export function createTrainingPlanHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Vary', 'Cookie');
    if (!['GET','PUT'].includes(req.method)) { res.setHeader('Allow','GET, PUT'); return res.status(405).json({code:'METHOD_NOT_ALLOWED'}); }
    try {
      const env = dependencies.env || process.env;
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req, env);
      const input = req.method === 'PUT' ? await jsonBody(req) : null;
      const database = dependencies.database || createTrainingPlanDatabase(env);
      const previous = await database.get();
      if (req.method === 'GET') return res.status(200).json({record:previous.record === null ? null : validateTrainingPlan(previous.record, {remote:true})});
      if ((previous.record?.revision || null) !== input.revision) throw new HttpError(409, 'TRAINING_PLAN_CONFLICT');
      const record = validateTrainingPlan({...input, revision:randomUUID(), updatedAt:new Date((dependencies.now || Date.now)()).toISOString()}, {remote:true});
      await database.put(record, previous.etag);
      return res.status(previous.record ? 200 : 201).json({record});
    } catch (error) {
      const failure = error instanceof HttpError ? error : new HttpError(503,'TRAINING_PLAN_UNAVAILABLE');
      return res.status(failure.status).json({code:failure.code});
    }
  };
}
