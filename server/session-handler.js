import { requireUser, HttpError } from './auth.js';

export function createSessionHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    try {
      const env = dependencies.env || process.env;
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      const user = await (dependencies.requireUser || requireUser)(req, env);
      return res.status(200).json({ email: user.email });
    } catch (error) {
      return res.status(error instanceof HttpError ? error.status : 503).json({ code: error instanceof HttpError ? error.code : 'AUTH_VERIFICATION_UNAVAILABLE' });
    }
  };
}
