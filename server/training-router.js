import { createActivityPlanHandler } from './relations-plan-handler.js';
import { createModuleHandler } from './module-handler.js';
import { createSeedInstructorHandler } from './seed-instructors-handler.js';
import { createTrainingPlanHandler } from './training-plan-handler.js';
import { createRelationsCasesHandler } from './relations-cases-handler.js';
import { createRelationsSummaryHandler } from './relations-summary-handler.js';


// Keep the public URLs stable while bundling training APIs into one Function.
export function createTrainingRouter(handlers = {
  modules: createModuleHandler(),
  'seed-instructors': createSeedInstructorHandler(),
  'training-plan': createTrainingPlanHandler(),
  'relations-cases': createRelationsCasesHandler(),
  'relations-plan': createActivityPlanHandler(),
  'relations-summary': createRelationsSummaryHandler(),
}) {
  return (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const section = path === '/api/training'
      ? req.query?.section ?? url.searchParams.get('section')
      : path.startsWith('/api/') ? path.slice(5) : null;
    if (typeof section === 'string' && Object.hasOwn(handlers, section)) return handlers[section](req, res);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(404).json({code:'NOT_FOUND'});
  };
}

