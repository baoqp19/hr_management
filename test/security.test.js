import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireUser, tokenVerificationError } from '../server/auth.js';
import { createRecruitmentHandler } from '../server/recruitment-handler.js';
import { createSessionHandler } from '../server/session-handler.js';
import { validateTask } from '../js/task-store.js';
import { csvCell, escapeHtml } from '../js/utils.js';
import { validateResponse } from '../js/api.js';
const env = { DATA_MODE: 'live', GOOGLE_CLIENT_ID: 'example-client', ALLOWED_EMAILS: 'approved@example.com' };
test('server auth fails closed for missing configuration, token, invalid token and disallowed account', async () => {
  await assert.rejects(requireUser({ headers: {} }, {}), { status: 503 });
  await assert.rejects(requireUser({ headers: {} }, env), { status: 401 });
  await assert.rejects(requireUser({ headers: { authorization: 'Bearer token' } }, env, async () => { throw new Error(); }), { status: 401 });
  await assert.rejects(requireUser({ headers: { authorization: 'Bearer token' } }, env, async () => ({ email: 'other@example.com', email_verified: true })), { status: 403 });
  await assert.rejects(requireUser({ headers: { authorization: 'Bearer token' } }, env, async () => ({ email: 'approved@example.com', email_verified: false })), { status: 403 });
  assert.deepEqual(await requireUser({ headers: { authorization: 'Bearer token' } }, env, async () => ({ email: 'approved@example.com', email_verified: true })), { email: 'approved@example.com' });
});
function response() { return { headers: {}, statusCode: null, body: null, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
test('session endpoint requires authorization, rejects unsupported methods and returns only verified identity', async () => {
  const handler = createSessionHandler({ env });
  const unauthorized = response();
  await handler({ method: 'GET', headers: {} }, unauthorized);
  assert.equal(unauthorized.statusCode, 401);
  const mutation = response();
  await handler({ method: 'PATCH', headers: {} }, mutation);
  assert.equal(mutation.statusCode, 405);
  const verified = createSessionHandler({ env, requireUser: async () => ({ email: 'approved@example.com', private: 'never expose' }) });
  const success = response();
  await verified({ method: 'GET', headers: {} }, success);
  assert.deepEqual(success.body, { email: 'approved@example.com' });
  assert.equal(success.headers['Cache-Control'], 'private, no-store');
  assert.equal(success.headers.Vary, 'Authorization, Cookie');
  const failed = createSessionHandler({ env, requireUser: async () => { throw new Error('PRIVATE_DETAILS'); } });
  const failure = response();
  await failed({ method: 'GET', headers: {} }, failure);
  assert.equal(failure.statusCode, 503);
  assert.deepEqual(failure.body, { code: 'AUTH_VERIFICATION_UNAVAILABLE' });
});
test('certificate network failures return 503 and are not reported as session expiry', async () => {
  const network = Object.assign(new Error('Failed to retrieve verification certificates: PRIVATE_TOKEN'), { code: 'EACCES' });
  await assert.rejects(requireUser({ headers: { authorization: 'Bearer test-token' } }, env, async () => { throw network; }), { status: 503, code: 'AUTH_VERIFICATION_UNAVAILABLE' });
  const handler = createRecruitmentHandler('dl', { env, requireUser: async () => { throw tokenVerificationError(network); }, readSheet: async () => assert.fail('Must not read without authentication') });
  const res = response();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { code: 'AUTH_VERIFICATION_UNAVAILABLE' });
  assert.equal(JSON.stringify(res.body).includes('PRIVATE_TOKEN'), false);
});
test('distinguishes actual expiry, clock, audience and invalid-token errors', () => {
  assert.equal(tokenVerificationError(new Error('Token used too late, private payload')).code, 'SESSION_EXPIRED');
  assert.equal(tokenVerificationError(new Error('Token used too early, private payload')).code, 'TOKEN_NOT_YET_VALID');
  assert.equal(tokenVerificationError(new Error('Wrong recipient, payload audience != requiredAudience')).code, 'TOKEN_AUDIENCE_MISMATCH');
  assert.equal(tokenVerificationError(new Error('Invalid token signature: private JWT')).code, 'INVALID_ID_TOKEN');
});
test('API rejects mutations and unauthorized reads before reaching Google', async () => {
  let reads = 0;
  const handler = createRecruitmentHandler('dl', { env, readSheet: async () => { reads++; return []; } });
  const mutation = response(); await handler({ method: 'POST', headers: {} }, mutation);
  assert.equal(mutation.statusCode, 405);
  const unauthorized = response(); await handler({ method: 'GET', headers: {} }, unauthorized);
  assert.equal(unauthorized.statusCode, 401);
  assert.equal(reads, 0);
  assert.equal(unauthorized.headers['Cache-Control'], 'private, no-store');
});
test('upstream failures never leak server credentials or private error details', async () => {
  const handler = createRecruitmentHandler('idl', { env, requireUser: async () => ({}), readSheet: async () => { throw new Error('PRIVATE_KEY and spreadsheet source data'); } });
  const res = response(); await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 502);
  assert.deepEqual(res.body, { code: 'SOURCE_READ_FAILED' });
});
test('authorized API returns only mapped dashboard fields and source metadata', async () => {
  const handler = createRecruitmentHandler('idl', { env, requireUser: async () => ({ email: 'approved@example.com' }), readSheet: async () => [['Group', 'Budget', 'Private employee number'], ['IDL 合计', 30, 'private-123']] });
  const res = response(); await handler({ method: 'GET', headers: { authorization: 'Bearer example' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'google-sheets');
  assert.equal(res.body.records[0].budget, 30);
  assert.equal(res.body.records[0].isTotal, true);
  assert.equal(JSON.stringify(res.body).includes('private-123'), false);
});
test('task validation constrains progress and normalizes completion', () => {
  const task = { title: 'Test', owner: 'HR', category: 'training', priority: 'high', status: 'inprogress', dueDate: '2026-12-02', progress: 50 };
  assert.throws(() => validateTask({ ...task, progress: 101 }));
  assert.throws(() => validateTask({ ...task, progress: -1 }));
  assert.throws(() => validateTask({ ...task, dueDate: '2026-02-31' }));
  assert.equal(validateTask({ ...task, progress: 100 }).status, 'done');
  assert.equal(validateTask({ ...task, status: 'done' }).progress, 100);
});
test('CSV protects spreadsheet formula injection; HTML escapes user task content', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell(' @SUM(1,2)'), '"\' @SUM(1,2)"');
  assert.equal(csvCell('normal, text'), '"normal, text"');
  assert.equal(escapeHtml('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;');
});
test('live response validation rejects fake sources and malformed numeric values', () => {
  const body = { module: 'dl', source: 'google-sheets', syncedAt: new Date().toISOString(), records: [{ group: 'BU1', rowType: 'snapshot', isTotal: false, active: 0 }] };
  assert.equal(validateResponse(body, 'dl'), body);
  assert.throws(() => validateResponse({ ...body, source: 'demo' }, 'dl'));
  assert.throws(() => validateResponse({ ...body, records: [{ ...body.records[0], active: '12' }] }, 'dl'));
});
