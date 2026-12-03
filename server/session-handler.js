import { requireUser, HttpError } from './auth.js';
import { createSessionCookie, clearSessionCookie, assertSameOrigin, SessionCookieError } from './session-cookie.js';
import { verifyPin } from './pin-auth.js';

export function createSessionHandler(dependencies = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie');
    if (!['GET', 'POST', 'DELETE'].includes(req.method)) { res.setHeader('Allow', 'GET, POST, DELETE'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
    try {
      if (req.method !== 'GET') assertSameOrigin(req);
      if (req.method === 'DELETE') {
        res.setHeader('Set-Cookie', clearSessionCookie(req));
        return res.status(200).json({ signedOut: true });
      }
      const env = dependencies.env || process.env;
      if (env.DATA_MODE !== 'live') throw new HttpError(503, 'LIVE_MODE_DISABLED');
      const user = req.method === 'POST'
        ? await (dependencies.verifyPin || verifyPin)(req, env)
        : await (dependencies.requireUser || requireUser)(req, env);
      if (req.method === 'POST') {
        const session = createSessionCookie(req, user, env);
        res.setHeader('Set-Cookie', session.header);
        return res.status(200).json({ authenticated: true, expiresAt: session.expiresAt });
      }
      return res.status(200).json({ authenticated: true, expiresAt: user.expiresAt });
    } catch (error) {
      const known = error instanceof HttpError || error instanceof SessionCookieError;
      if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
      if (known && [401, 403].includes(error.status) && error.code !== 'INVALID_ORIGIN') res.setHeader('Set-Cookie', clearSessionCookie(req));
      return res.status(known ? error.status : 503).json({ code: known ? error.code : 'AUTH_UNAVAILABLE' });
    }
  };
}
