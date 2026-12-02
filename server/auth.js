import { OAuth2Client } from 'google-auth-library';
export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function allowedEmails(env = process.env) {
  return (env.ALLOWED_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
}
export async function requireUser(req, env = process.env, verify) {
  if (!env.GOOGLE_CLIENT_ID || !allowedEmails(env).length) throw new HttpError(503, 'ACCESS_NOT_CONFIGURED');
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) throw new HttpError(401, 'SIGN_IN_REQUIRED');
  let payload;
  try {
    if (verify) payload = await verify(match[1], env.GOOGLE_CLIENT_ID);
    else {
      const ticket = await new OAuth2Client(env.GOOGLE_CLIENT_ID).verifyIdToken({ idToken: match[1], audience: env.GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    }
  } catch { throw new HttpError(401, 'SESSION_EXPIRED'); }
  if (!payload?.email_verified || !allowedEmails(env).includes(payload.email?.toLowerCase())) throw new HttpError(403, 'ACCESS_DENIED');
  return { email: payload.email };
}
