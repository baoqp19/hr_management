import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError, accessConfigured } from './auth.js';
import { databaseAccessToken, taskDatabaseUrl } from './task-database.js';

const windowMs = 15 * 60 * 1000;
const cooldownMs = 2 * 60 * 1000;
const perClientLimit = 5;
const globalLimit = 100;

export function createPinAttemptStore(env = process.env, dependencies = {}) {
  const origin = taskDatabaseUrl(env);
  const request = dependencies.fetch || fetch;
  const token = dependencies.accessToken || (() => databaseAccessToken(env));
  const scope = createHash('sha256').update(env.VERCEL_ENV || 'local').digest('hex');
  const url = `${origin}/vnhr/auth/pinAttempts/${scope}.json`;
  async function call(options) {
    const response = await request(url, {
      ...options, headers: { Authorization: `Bearer ${await token()}`, ...options.headers },
      signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    if (response.status === 412) return null;
    if (!response.ok) throw new HttpError(503, 'AUTH_UNAVAILABLE');
    return response;
  }
  return {
    async get() {
      const response = await call({ headers: { 'X-Firebase-ETag': 'true' } });
      const etag = response?.headers.get('etag');
      if (!etag) throw new HttpError(503, 'AUTH_UNAVAILABLE');
      return { value: await response.json(), etag };
    },
    async put(value, etag) {
      return Boolean(await call({ method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(value) }));
    },
  };
}

export async function reservePinAttempt(req, env, dependencies = {}) {
  const store = dependencies.store || createPinAttemptStore(env);
  const now = (dependencies.now || Date.now)();
  // Vercel supplies this header; local development trusts only the socket peer.
  // https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for
  const ip = env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
  const client = createHmac('sha256', env.SESSION_SECRET || env.GOOGLE_PRIVATE_KEY).update(String(ip || 'unknown')).digest('hex');
  for (let retry = 0; retry < 8; retry++) {
    const { value, etag } = await store.get();
    if (value !== null && (!Number.isFinite(value?.startedAt) || !Number.isInteger(value?.total) || value.total < 0 || !value.clients || typeof value.clients !== 'object' || Array.isArray(value.clients))) throw new HttpError(503, 'AUTH_UNAVAILABLE');
    const state = value && now >= value.startedAt && now - value.startedAt < windowMs ? structuredClone(value) : { startedAt: now, total: 0, clients: {} };
    // A client's cooldown can cross the shared counter's reset boundary.
    state.blockedUntil = Object.fromEntries(Object.entries(value?.blockedUntil ?? {}).filter(([,until]) => until > now));
    let attempts = state.clients[client] ?? 0;
    if (!Number.isInteger(attempts) || attempts < 0) throw new HttpError(503, 'AUTH_UNAVAILABLE');
    // Older records only have the start of the counting window.
    const clientUntil = state.blockedUntil[client] ?? (attempts >= perClientLimit ? state.startedAt + cooldownMs : 0);
    const globalUntil = state.total >= globalLimit ? state.startedAt + windowMs : 0;
    const retryAt = Math.max(clientUntil, globalUntil);
    if (retryAt > now) {
      const error = new HttpError(429, 'PIN_RATE_LIMITED');
      error.retryAfter = Math.ceil((retryAt - now) / 1000);
      throw error;
    }
    if (attempts >= perClientLimit) attempts = 0;
    state.total++; state.clients[client] = attempts + 1;
    if (attempts + 1 === perClientLimit) state.blockedUntil[client] = now + cooldownMs;
    // Reserve atomically before checking the PIN, across all server instances.
    if (await store.put(state, etag)) return;
  }
  const error = new HttpError(429, 'PIN_RATE_LIMITED');
  error.retryAfter = 1;
  throw error;
}

async function readPin(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'INVALID_PIN');
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > 512) throw new HttpError(413, 'INVALID_PIN');
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  try {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      if (Buffer.byteLength(body) > 512) throw new Error();
      body = JSON.parse(String(body));
    }
    if (!body || Array.isArray(body) || typeof body !== 'object' || typeof body.pin !== 'string' || !/^\d{6,8}$/.test(body.pin)) throw new Error();
    return body.pin;
  } catch { throw new HttpError(401, 'INVALID_PIN'); }
}

export async function verifyPin(req, env = process.env, dependencies = {}) {
  if (!accessConfigured(env)) throw new HttpError(503, 'ACCESS_NOT_CONFIGURED');
  await (dependencies.reserveAttempt || reservePinAttempt)(req, env);
  const pin = await readPin(req);
  const actual = createHash('sha256').update(pin).digest();
  const expected = createHash('sha256').update(env.ACCESS_PIN).digest();
  if (!timingSafeEqual(actual, expected)) throw new HttpError(401, 'INVALID_PIN');
  return { authenticated: true };
}
