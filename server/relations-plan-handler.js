import { requireUser, HttpError } from './auth.js';
import { databaseAccessToken, taskDatabaseUrl } from './task-database.js';
import { activityPlan } from '../data/relations-plan-2027.js';
import { validateModulePhotos } from '../js/module-photos.js';
import { readModuleBody } from './module-handler.js';
import { createTrainingPlanDatabase } from './training-plan-handler.js';
import { initialTrainingPlan } from '../js/training-plan-model.js';

function validateField(field, body) {
  if (!body || !Object.hasOwn(body, field)) throw new Error();
  if (field === 'photos' && Array.isArray(body.photos)) return validateModulePhotos(body.photos);
  const count = body.count;
  if (field === 'count' && (count === null || (Number.isSafeInteger(count) && count >= 0 && count <= 1000000))) return count;
  throw new Error();
}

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
      const id = req.query?.id ?? query.get('id');
      const done = req.query?.done ?? query.get('done');
      const field = req.query?.field ?? query.get('field');
      const scope = req.query?.scope ?? query.get('scope');
      if (scope && scope !== 'training') throw new HttpError(400, 'INVALID_ACTIVITY');
      const training = scope === 'training';
      let rows = activityPlan;
      if (training) {
        const db = deps.trainingDatabase || createTrainingPlanDatabase(env, deps);
        const { record } = await db.get();
        rows = (record ?? initialTrainingPlan()).rows;
      }
      if ((writing || field) && !rows.some(row => row.id === id)) throw new HttpError(400, 'INVALID_ACTIVITY');
      if (field && field !== 'photos' && !(writing && field === 'count')) throw new HttpError(400, 'INVALID_ACTIVITY_FIELD');
      if (writing && !field && !['true', 'false'].includes(done)) {
        throw new HttpError(400, 'INVALID_ACTIVITY_STATUS');
      }
      const input = writing && field ? await readModuleBody(req, body => validateField(field, body)) : null;
      const token = await (deps.accessToken || databaseAccessToken)(env);
      // Keep full images outside the annual list. Update the badge and files atomically.
      const patch = writing && field === 'photos';
      let path = '/2027';
      if (patch) path = '';
      else if (field === 'photos') path = '/photos2027/' + id;
      else if (field === 'count') path = '/2027/counts/' + id;
      else if (writing) path += (training ? '/statuses/' : '/') + id;
      const root = training ? '/vnhr/trainingActivities' : '/vnhr/relationsPlans';
      const body = patch ? JSON.stringify({ ['2027/photoCounts/' + id]: input.length, ['photos2027/' + id]: input.length ? input : null })
        : field === 'count' ? JSON.stringify(input) : writing ? done : undefined;
      const response = await (deps.fetch || fetch)(taskDatabaseUrl(env) + root + path + '.json', {
        method: patch ? 'PATCH' : req.method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body, signal: AbortSignal.timeout(15000), redirect: 'error',
      });
      if (!response.ok) throw new HttpError(503, 'ACTIVITY_PLAN_UNAVAILABLE');
      if (writing && field) return res.status(200).json({ id, saved: true });
      const value = await response.json();
      if (field === 'photos') return res.status(200).json({photos:validateModulePhotos(value)});
      if (writing) return res.status(200).json({ id, done: value });
      const statuses = training ? value?.statuses : value;
      const pick = values => Object.fromEntries(rows.map(({id}) => [id, values?.[id]]).filter(([,v]) => Number.isSafeInteger(v)));
      return res.status(200).json({ counts:pick(value?.counts), photoCounts:pick(value?.photoCounts),
        statuses: Object.fromEntries(rows.map(({ id }) => [id, statuses?.[id] === true])) });
    } catch (error) {
      const failure = error instanceof HttpError ? error : new HttpError(503, 'ACTIVITY_PLAN_UNAVAILABLE');
      return res.status(failure.status).json({ code: failure.code });
    }
  };
}
