import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessConfigured } from '../server/auth.js';
import { createPinAttemptStore, reservePinAttempt, verifyPin } from '../server/pin-auth.js';
import { createSessionHandler } from '../server/session-handler.js';
import configHandler from '../api/config.js';

const env = { DATA_MODE: 'live', ACCESS_PIN: '48261937', SESSION_SECRET: 'test-only-secret-with-at-least-thirty-two-characters' };
const request = pin => ({ method: 'POST', headers: { host: 'app.example.com', 'x-vnhr-request': '1', 'content-type': 'application/json' }, body: { pin }, socket: { remoteAddress: '127.0.0.1' } });
function memoryStore() {
  let value = null, revision = 0;
  return {
    get: async () => ({ value: structuredClone(value), etag: String(revision) }),
    put: async (next, etag) => {
      if (etag !== String(revision)) return false;
      value = structuredClone(next); revision++; return true;
    },
  };
}
function response() { return { headers: {}, setHeader(name, value) { this.headers[name] = value; }, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } }; }

test('PIN verification accepts leading zeros and rejects incorrect, truncated or non-string passwords', async () => {
  const dependencies = { reserveAttempt: async () => {} };
  assert.equal(accessConfigured(env), true);
  assert.deepEqual(await verifyPin(request(env.ACCESS_PIN), env, dependencies), { authenticated: true });
  const zeroEnv = { ...env, ACCESS_PIN: '001234' };
  assert.deepEqual(await verifyPin(request('001234'), zeroEnv, dependencies), { authenticated: true });
  for (const pin of ['482619', '4826193x', ' 48261937', '', 48261937, { pin: env.ACCESS_PIN }]) {
    await assert.rejects(verifyPin(request(pin), env, dependencies), { code: 'INVALID_PIN' });
  }
  for (const ACCESS_PIN of ['', '123', '123456789', 'abcdef']) assert.equal(accessConfigured({ ...env, ACCESS_PIN }), false);
  await assert.rejects(verifyPin(request(env.ACCESS_PIN), { ...env, ACCESS_PIN: '' }, dependencies), { code: 'ACCESS_NOT_CONFIGURED' });
});

test('distributed throttling caps concurrent attempts and ignores spoofed proxy headers locally', async () => {
  const store = memoryStore();
  let now = 1000;
  const dependencies = { store, now: () => now };
  const req = request(env.ACCESS_PIN);
  const results = await Promise.allSettled(Array.from({ length: 10 }, (_, index) => reservePinAttempt({ ...req, headers: { ...req.headers, 'x-forwarded-for': `fake-${index}`, 'x-vercel-forwarded-for': `fake-${index}` } }, env, dependencies)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 5);
  for (const result of results.filter(result => result.status === 'rejected')) assert.equal(result.reason.code, 'PIN_RATE_LIMITED');
  const saved = (await store.get()).value;
  assert.equal(saved.total, 5);
  assert.equal(Object.keys(saved.clients).length, 1);
  assert.equal(JSON.stringify(saved).includes('127.0.0.1'), false);
  assert.equal(JSON.stringify(saved).includes(env.ACCESS_PIN), false);
  now += 15 * 60 * 1000;
  await reservePinAttempt(req, env, dependencies);
  assert.equal((await store.get()).value.total, 1);
});

test('global throttling bounds guesses from many clients and storage outages fail closed', async () => {
  const store = memoryStore();
  const vercelEnv = { ...env, VERCEL: '1' };
  const dependencies = { store, now: () => 1000 };
  for (let index = 0; index < 100; index++) await reservePinAttempt({ headers: { 'x-vercel-forwarded-for': `client-${index}` } }, vercelEnv, dependencies);
  await assert.rejects(reservePinAttempt({ headers: { 'x-vercel-forwarded-for': 'new-client' } }, vercelEnv, dependencies), { code: 'PIN_RATE_LIMITED' });
  await assert.rejects(reservePinAttempt(request(env.ACCESS_PIN), env, { store: { get: async () => ({ value: { broken: true }, etag: 'bad' }) } }), { code: 'AUTH_UNAVAILABLE' });
});

test('attempt storage uses a private Firebase path and conditional writes', async () => {
  let conflict = false;
  const store = createPinAttemptStore({ ...env, TASKS_DATABASE_URL: 'https://example-default-rtdb.firebaseio.com/' }, {
    accessToken: async () => 'test-server-only-token',
    fetch: async (url, options) => {
      assert.match(url, /\/vnhr\/auth\/pinAttempts\/[a-f0-9]{64}\.json$/);
      assert.equal(url.includes('test-server-only-token'), false);
      assert.equal(options.headers.Authorization, 'Bearer test-server-only-token');
      if (options.method === 'PUT') {
        assert.equal(options.headers['If-Match'], '"version-1"');
        return new Response(null, { status: conflict ? 412 : 200 });
      }
      assert.equal(options.headers['X-Firebase-ETag'], 'true');
      return new Response('null', { status: 200, headers: { etag: '"version-1"' } });
    },
  });
  const snapshot = await store.get();
  assert.equal(snapshot.value, null);
  assert.equal(await store.put({ startedAt: 1000, total: 1, clients: {} }, snapshot.etag), true);
  conflict = true;
  assert.equal(await store.put({}, snapshot.etag), false);
});

test('session errors expose neither PIN nor upstream details and include retry timing', async () => {
  const handler = createSessionHandler({ env, verifyPin: req => verifyPin(req, env, { reserveAttempt: async () => { throw new Error('PRIVATE_DETAILS'); } }) });
  const res = response();
  await handler(request(env.ACCESS_PIN), res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { code: 'AUTH_UNAVAILABLE' });
  const store = memoryStore();
  const throttled = createSessionHandler({ env, verifyPin: req => verifyPin(req, env, { reserveAttempt: (req, env) => reservePinAttempt(req, env, { store, now: () => 1000 }) }) });
  for (let index = 0; index < 5; index++) await throttled(request('99999999'), response());
  const limited = response();
  await throttled(request(env.ACCESS_PIN), limited);
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers['Retry-After'], '120');
  assert.equal(JSON.stringify(limited.body).includes(env.ACCESS_PIN), false);
});

test('PIN cooldown lasts two minutes from the fifth attempt even across a global reset', async () => {
  for (const offset of [40000, 890000]) {
    const store = memoryStore();
    let now = 1000;
    const req = request(env.ACCESS_PIN);
    const attempt = () => reservePinAttempt(req, env, { store, now: () => now });
    for (let i=0; i<4; i++) await attempt();
    now += offset;
    await attempt();
    await assert.rejects(attempt(), {code:'PIN_RATE_LIMITED', retryAfter:120});
    now += 60000;
    await reservePinAttempt({...req, socket:{remoteAddress:'127.0.0.2'}}, env, {store, now:()=>now});
    await assert.rejects(attempt(), {code:'PIN_RATE_LIMITED', retryAfter:60});
    now += 59999;
    await assert.rejects(attempt(), {code:'PIN_RATE_LIMITED', retryAfter:1});
    now++;
    await attempt();
  }
});

test('runtime config returns only password length and configured status, with no OAuth identity', () => {
  const saved = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const res = response();
    configHandler({ method: 'GET' }, res);
    assert.equal(res.body.authMethod, 'pin');
    assert.equal(res.body.pinLength, 8);
    assert.equal(res.body.accessConfigured, true);
    assert.equal(JSON.stringify(res.body).includes(env.ACCESS_PIN), false);
    assert.equal(Object.hasOwn(res.body, 'clientId'), false);
  } finally {
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
