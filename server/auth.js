import { readSessionCookie, assertSameOrigin } from './session-cookie.js';
export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function accessConfigured(env = process.env) {
  const secret = env.SESSION_SECRET || env.GOOGLE_PRIVATE_KEY;
  return /^\d{6,8}$/.test(env.ACCESS_PIN || '') && typeof secret === 'string' && secret.length >= 32;
}
export async function requireUser(req, env = process.env) {
  if (!accessConfigured(env)) throw new HttpError(503, 'ACCESS_NOT_CONFIGURED');
  // Only server-signed PIN sessions are accepted; former Google tokens cannot unlock data.
  if (req.headers.authorization) throw new HttpError(401, 'INVALID_SESSION');
  let session;
  try {
    session = readSessionCookie(req, env);
    if (session && !['GET', 'HEAD'].includes(req.method || 'GET')) assertSameOrigin(req);
  } catch (error) { throw new HttpError(error.status || 401, error.code || 'INVALID_SESSION'); }
  if (!session) throw new HttpError(401, 'SIGN_IN_REQUIRED');
  return session;
}
