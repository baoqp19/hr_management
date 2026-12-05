import { requireUser, HttpError } from './auth.js';
import { readSheet } from './google-sheets.js';
import { mapSheet } from './data-mapper.js';
import { getSheetConfig } from '../config/sheets.config.js';
import { readIDLTurnover } from './idl-turnover-source.js';
export function createRecruitmentHandler(module, dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie');
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    const env = dependencies.env || process.env;
    try {
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req, env);
      const config = getSheetConfig(module, env);
      const read=dependencies.readSheet || readSheet;
      const [values,turnover]=await Promise.all([
        read(config,env),
        module === 'idl' ? readIDLTurnover(env,read) : undefined,
      ]);
      const mapped = mapSheet(values, config);
      return res.status(200).json({ module, source: 'google-sheets', syncedAt: new Date().toISOString(), ...mapped, ...(turnover ? {turnover} : {}) });
    } catch (error) {
      // Never return Google error details, source cell content, IDs, credentials or keys.
      return res.status(error instanceof HttpError ? error.status : 502).json({ code: error instanceof HttpError ? error.code : 'SOURCE_READ_FAILED' });
    }
  };
}
