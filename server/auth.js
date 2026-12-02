import { OAuth2Client } from 'google-auth-library';
import { readSessionCookie, assertSameOrigin } from './session-cookie.js';
let oauthClient;
let oauthClientId;
export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function allowedEmails(env = process.env) {
  return (env.ALLOWED_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
}
export function tokenVerificationError(error) {
  const message = String(error?.message || '');
  const code = error?.code || error?.cause?.code;
  // Certificate retrieval is a server/network problem, not an expired user session.
  if (/Failed to retrieve verification certificates/i.test(message)
      || ['EACCES', 'EPERM', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(code)
      || error?.response?.status >= 500) return new HttpError(503, 'AUTH_VERIFICATION_UNAVAILABLE');
  if (/Token used too late|token (?:has )?expired/i.test(message)) return new HttpError(401, 'SESSION_EXPIRED');
  if (/Token used too early/i.test(message)) return new HttpError(401, 'TOKEN_NOT_YET_VALID');
  if (/Wrong recipient|audience.*(?:mismatch|requiredAudience)/i.test(message)) return new HttpError(401, 'TOKEN_AUDIENCE_MISMATCH');
  return new HttpError(401, 'INVALID_ID_TOKEN');
}
export async function requireUser(req, env = process.env, verify) {
  if (!env.GOOGLE_CLIENT_ID || !allowedEmails(env).length) throw new HttpError(503, 'ACCESS_NOT_CONFIGURED');
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) {
    if (req.headers.authorization) throw new HttpError(401, 'INVALID_ID_TOKEN');
    let session;
    try {
      session = readSessionCookie(req, env);
      if (session && !['GET', 'HEAD'].includes(req.method || 'GET')) assertSameOrigin(req);
    } catch (error) { throw new HttpError(error.status || 401, error.code || 'INVALID_ID_TOKEN'); }
    if (!session) throw new HttpError(401, 'SIGN_IN_REQUIRED');
    if (!allowedEmails(env).includes(session.email.toLowerCase())) throw new HttpError(403, 'ACCESS_DENIED');
    return session;
  }
  let payload;
  try {
    if (verify) payload = await verify(match[1], env.GOOGLE_CLIENT_ID);
    else {
      // Reuse the client so Google verification certificates are cached and rotated normally.
      if (!oauthClient || oauthClientId !== env.GOOGLE_CLIENT_ID) {
        oauthClientId = env.GOOGLE_CLIENT_ID;
        oauthClient = new OAuth2Client({ clientId: env.GOOGLE_CLIENT_ID, transporterOptions: { timeout: 10000 } });
      }
      const ticket = await oauthClient.verifyIdToken({ idToken: match[1], audience: env.GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    }
  } catch (error) { throw tokenVerificationError(error); }
  if (!payload?.email_verified || !allowedEmails(env).includes(payload.email?.toLowerCase())) throw new HttpError(403, 'ACCESS_DENIED');
  return { email: payload.email, ...(Number.isFinite(payload.exp) ? { expiresAt: payload.exp * 1000 } : {}) };
}
