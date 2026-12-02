import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createSessionCookie, readSessionCookie, clearSessionCookie } from '../server/session-cookie.js';
import { requireUser } from '../server/auth.js';
import { createSessionHandler } from '../server/session-handler.js';

const env = { DATA_MODE: 'live', GOOGLE_CLIENT_ID: 'test-client', ALLOWED_EMAILS: 'approved@example.com', SESSION_SECRET: 'test-only-secret-with-at-least-thirty-two-characters' };
const secureHeaders = { host: 'app.example.com', 'x-forwarded-proto': 'https' };
const cookiePair = header => header.split(';')[0];
test('session cookies survive a new request, use secure flags and expire with the verified login', () => {
  const now = Date.now();
  const user = { email: 'approved@example.com', expiresAt: now + 600000 };
  const session = createSessionCookie({ headers: secureHeaders }, user, env, now);
  assert.match(session.header, /^__Host-vnhr_session=/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(session.header.includes(flag));
  assert.ok(session.expiresAt <= user.expiresAt);
  const restored = readSessionCookie({ headers: { ...secureHeaders, cookie: cookiePair(session.header) } }, env, now + 1000);
  assert.deepEqual(restored, { email: user.email, expiresAt: session.expiresAt });
  assert.throws(() => readSessionCookie({ headers: { ...secureHeaders, cookie: cookiePair(session.header) } }, env, session.expiresAt + 1), { code: 'SESSION_EXPIRED' });
  assert.match(clearSessionCookie({ headers: secureHeaders }), /Max-Age=0/);
  const bounded = createSessionCookie({ headers: secureHeaders }, { ...user, expiresAt: now + 86400000 }, env, now);
  assert.ok(bounded.expiresAt <= now + 3600000);
});
test('tampering, changed signing key, changed audience, changed host and duplicate cookies are rejected', () => {
  const session = createSessionCookie({ headers: secureHeaders }, { email: 'approved@example.com', expiresAt: Date.now() + 600000 }, env);
  const cookie = cookiePair(session.header);
  const req = { headers: { ...secureHeaders, cookie } };
  const [name, value] = cookie.split('=');
  const [data, mac] = value.split('.');
  const tampered = `${name}=${data}.${mac[0] === 'a' ? 'b' : 'a'}${mac.slice(1)}`;
  assert.throws(() => readSessionCookie({ headers: { ...secureHeaders, cookie: tampered } }, env), { code: 'INVALID_ID_TOKEN' });
  assert.throws(() => readSessionCookie(req, { ...env, SESSION_SECRET: 'another-key-with-at-least-thirty-two-characters' }), { code: 'INVALID_ID_TOKEN' });
  assert.throws(() => readSessionCookie(req, { ...env, GOOGLE_CLIENT_ID: 'different-client' }), { code: 'INVALID_ID_TOKEN' });
  assert.throws(() => readSessionCookie({ headers: { ...req.headers, host: 'other.example.com' } }, env), { code: 'INVALID_ID_TOKEN' });
  assert.throws(() => readSessionCookie({ headers: { ...req.headers, cookie: `${cookie}; ${cookie}` } }, env), { code: 'INVALID_ID_TOKEN' });
});
test('existing server private key can back sessions without adding a new required environment variable', () => {
  const fallback = { ...env, SESSION_SECRET: '', GOOGLE_PRIVATE_KEY: 'test-server-key-with-more-than-thirty-two-characters' };
  const header = createSessionCookie({ headers: secureHeaders }, { email: 'approved@example.com', expiresAt: Date.now() + 60000 }, fallback).header;
  assert.equal(readSessionCookie({ headers: { ...secureHeaders, cookie: cookiePair(header) } }, fallback).email, 'approved@example.com');
  assert.throws(() => createSessionCookie({ headers: secureHeaders }, { email: 'approved@example.com', expiresAt: Date.now() + 60000 }, { ...env, SESSION_SECRET: '' }), { code: 'SESSION_NOT_CONFIGURED' });
});
test('cookie sessions recheck whitelist and enforce origin on write requests', async () => {
  const cookie = cookiePair(createSessionCookie({ headers: secureHeaders }, { email: 'approved@example.com', expiresAt: Date.now() + 60000 }, env).header);
  const headers = { ...secureHeaders, cookie };
  const user = await requireUser({ method: 'GET', headers }, env);
  assert.equal(user.email, 'approved@example.com');
  await assert.rejects(requireUser({ method: 'GET', headers }, { ...env, ALLOWED_EMAILS: 'someone-else@example.com' }), { code: 'ACCESS_DENIED' });
  await assert.rejects(requireUser({ method: 'PUT', headers }, env), { code: 'INVALID_ORIGIN' });
  await assert.rejects(requireUser({ method: 'DELETE', headers: { ...headers, 'x-vnhr-request': '1', origin: 'https://evil.example' } }, env), { code: 'INVALID_ORIGIN' });
  assert.equal((await requireUser({ method: 'POST', headers: { ...headers, 'x-vnhr-request': '1', origin: 'https://app.example.com' } }, env)).email, user.email);
});
test('HTTP login establishes a cookie, reload restores it, and logout removes it', async context => {
  let googleVerifications = 0;
  const handler = createSessionHandler({ env, requireUser: req => requireUser(req, env, async token => {
    assert.equal(token, 'verified-google-token'); googleVerifications++;
    return { email: 'approved@example.com', email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600 };
  }) });
  const server = createServer((req, res) => {
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return res; };
    handler(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const rejected = await fetch(origin, { method: 'POST', headers: { Authorization: 'Bearer verified-google-token' } });
  assert.equal(rejected.status, 403);
  const response = await fetch(origin, { method: 'POST', headers: { Authorization: 'Bearer verified-google-token', 'X-VNHR-Request': '1', Origin: origin } });
  assert.equal(response.status, 200);
  const cookie = cookiePair(response.headers.get('set-cookie'));
  assert.equal(cookie.includes('verified-google-token'), false);
  const login = await response.json();
  const reload = await fetch(origin, { headers: { Cookie: cookie } });
  assert.equal(reload.status, 200);
  assert.deepEqual(await reload.json(), login);
  assert.equal(googleVerifications, 1);
  const logout = await fetch(origin, { method: 'DELETE', headers: { Cookie: cookie, 'X-VNHR-Request': '1', Origin: origin } });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await fetch(origin)).status, 401);
});
