import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export class SessionCookieError extends Error {
  constructor(code, status = 401) { super(code); this.code = code; this.status = status; }
}
function signingKey(env) {
  const secret = env.SESSION_SECRET || env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!secret || secret.length < 32) throw new SessionCookieError('SESSION_NOT_CONFIGURED', 503);
  return createHash('sha256').update('vnhr.session.v1\0').update(secret).digest();
}
function signature(data, env) { return createHmac('sha256', signingKey(env)).update(`v1.${data}`).digest(); }
function secureRequest(req) { return req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted); }
function cookieName(req) { return secureRequest(req) ? '__Host-vnhr_session' : 'vnhr_session'; }
export function assertSameOrigin(req) {
  if (req.headers['x-vnhr-request'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site') throw new SessionCookieError('INVALID_ORIGIN', 403);
  if (req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin);
      if (origin.host.toLowerCase() !== String(req.headers.host).toLowerCase() || origin.protocol !== (secureRequest(req) ? 'https:' : 'http:')) throw new Error();
    }
    catch { throw new SessionCookieError('INVALID_ORIGIN', 403); }
  }
}
export function createSessionCookie(req, user, env, now = Date.now()) {
  const expiresAt = Math.floor(Math.min(user.expiresAt, now + 3600000) / 1000) * 1000;
  if (!Number.isFinite(expiresAt) || expiresAt <= now) throw new SessionCookieError('SESSION_EXPIRED');
  const payload = Buffer.from(JSON.stringify({ v: 1, email: user.email, aud: env.GOOGLE_CLIENT_ID, host: req.headers.host || '', iat: Math.floor(now / 1000), exp: expiresAt / 1000 })).toString('base64url');
  const value = `${payload}.${signature(payload, env).toString('base64url')}`;
  return { expiresAt, header: `${cookieName(req)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor((expiresAt - now) / 1000)}; Expires=${new Date(expiresAt).toUTCString()}${secureRequest(req) ? '; Secure' : ''}` };
}
export function clearSessionCookie(req) {
  return `${cookieName(req)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureRequest(req) ? '; Secure' : ''}`;
}
export function readSessionCookie(req, env, now = Date.now()) {
  const values = String(req.headers.cookie || '').split(';').map(part => part.trim()).filter(part => part.startsWith(`${cookieName(req)}=`));
  if (!values.length) return null;
  if (values.length !== 1) throw new SessionCookieError('INVALID_ID_TOKEN');
  try {
    const value = values[0].slice(cookieName(req).length + 1);
    if (value.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const [data, mac] = value.split('.');
    const expected = signature(data, env);
    const actual = Buffer.from(mac, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error();
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    const seconds = Math.floor(now / 1000);
    if (payload.v !== 1 || payload.aud !== env.GOOGLE_CLIENT_ID || payload.host !== (req.headers.host || '') || typeof payload.email !== 'string'
        || !Number.isInteger(payload.exp) || !Number.isInteger(payload.iat) || payload.iat > seconds + 30 || payload.exp - payload.iat > 3600) throw new Error();
    if (payload.exp <= seconds) throw new SessionCookieError('SESSION_EXPIRED');
    return { email: payload.email, expiresAt: payload.exp * 1000 };
  } catch (error) {
    if (error instanceof SessionCookieError) throw error;
    throw new SessionCookieError('INVALID_ID_TOKEN');
  }
}
