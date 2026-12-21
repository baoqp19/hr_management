import { requireUser, HttpError } from './auth.js';
import { databaseAccessToken, taskDatabaseUrl } from './task-database.js';
import { activityPlan } from '../data/relations-plan-2027.js';

export function createActivityPlanHandler(deps = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    try {
      const env = deps.env || process.env;
      if (!['GET', 'PUT'].includes(req.method)) throw new HttpError(405, 'METHOD_NOT_ALLOWED');
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      await (deps.requireUser || requireUser)(req, env);
      const writing = req.method === 'PUT';
      const query = new URL(req.url, 'http://localhost').searchParams;
      const id = query.get('id');
      const done = query.get('done');
      if (writing && (!activityPlan.some(row => row.id === id) || !['true', 'false'].includes(done))) {
        throw new HttpError(400, 'INVALID_ACTIVITY_STATUS');
      }
      const token = await (deps.accessToken || databaseAccessToken)(env);
      const path = '/vnhr/relationsPlans/2027' + (writing ? '/' + id : '');
      const response = await (deps.fetch || fetch)(taskDatabaseUrl(env) + path + '.json', {
        method: req.method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: writing ? done : undefined, signal: AbortSignal.timeout(15000), redirect: 'error',
      });
      if (!response.ok) throw new HttpError(503, 'ACTIVITY_PLAN_UNAVAILABLE');
      const value = await response.json();
      if (writing) return res.status(200).json({ id, done: value });
      return res.status(200).json({ statuses: Object.fromEntries(activityPlan.map(({ id }) => [id, value?.[id] === true])) });
    } catch (error) {
      const failure = error instanceof HttpError ? error : new HttpError(503, 'ACTIVITY_PLAN_UNAVAILABLE');
      return res.status(failure.status).json({ code: failure.code });
    }
  };
}
