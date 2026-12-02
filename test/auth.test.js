import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { configureAuth, isSignedIn, isSigningIn, renderGoogleButton, signOut, settingsContent, loginWall, refreshAuthUI, restoreSession } from '../js/auth.js';
import { hasToken, setSessionAuthenticated } from '../js/api.js';
import { setLocale, localize } from '../js/i18n.js';

const originalFetch = globalThis.fetch;
let notifications, logins, logouts, callback;
function setup() {
  globalThis.document = parseHTML('<html><body><strong id="profile-name"></strong><small id="profile-role"></small><button id="account-action"></button><div id="google-login"></div><div id="settings-modal"></div><div id="app-toast"><span id="toast-message"></span></div></body></html>').document;
  globalThis.window = new EventTarget();
  notifications = []; logins = 0; logouts = 0;
  window.bootstrap = {
    Modal: { getInstance: () => ({ hide() {} }) },
    Toast: { getOrCreateInstance: () => ({ show() { notifications.push(document.querySelector('#toast-message').textContent); } }) },
  };
  window.google = { accounts: { id: { initialize(options) { callback = options.callback; }, renderButton() {}, disableAutoSelect() {} } } };
  configureAuth({ mode: 'live', clientId: 'test-client', accessConfigured: true }, () => logins++, () => logouts++);
  setLocale('vi-VN');
  refreshAuthUI();
}
function credential(expires = Date.now() + 60000) {
  return { credential: `test.${Buffer.from(JSON.stringify({ exp: Math.floor(expires / 1000), email: 'unverified@example.com' })).toString('base64url')}.signature` };
}
function reply(body, status = 200) { return { ok: status === 200, status, json: async () => typeof body.email === 'string' ? { expiresAt: Date.now() + 60000, ...body } : body }; }
function mockFetch(handler) {
  globalThis.fetch = (url, options) => options.method === 'DELETE' ? Promise.resolve(reply({ signedOut: true })) : handler(url, options);
}
afterEach(async () => {
  await signOut();
  globalThis.fetch = originalFetch;
  setLocale('zh-CN');
  delete globalThis.document; delete globalThis.window;
  delete globalThis.sessionStorage;
});

test('login waits for server authorization, displays verified email and logout notifies once', async () => {
  setup();
  let resolve;
  mockFetch((url, options) => {
    assert.equal(url, '/api/session');
    assert.equal(options.method, 'POST');
    assert.match(options.headers.Authorization, /^Bearer /);
    return new Promise(done => { resolve = done; });
  });
  await renderGoogleButton('google-login');
  const pending = callback(credential());
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.equal(isSigningIn(), true); assert.equal(logins, 0);
  assert.match(document.querySelector('#profile-role').textContent, /Đang xác thực/);
  resolve(reply({ email: 'approved@example.com' }));
  await pending;
  assert.equal(isSignedIn(), true); assert.equal(hasToken(), true); assert.equal(logins, 1);
  assert.equal(document.querySelector('#profile-name').textContent, 'approved@example.com');
  assert.deepEqual(notifications, ['Đăng nhập thành công']);
  assert.match(settingsContent({ interval: 60000 }), /approved@example.com/);
  await signOut();
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false); assert.equal(logouts, 1);
  assert.equal(document.querySelector('#account-action').textContent.trim(), 'Đăng nhập');
  assert.equal(document.querySelector('#profile-role').textContent, 'Chưa đăng nhập');
  assert.deepEqual(notifications, ['Đăng nhập thành công', 'Đăng xuất thành công']);
  assert.equal(settingsContent({ interval: 60000 }).includes('approved@example.com'), false);
  const wall = parseHTML(`<html><body>${loginWall()}</body></html>`).document;
  localize(wall);
  assert.match(wall.querySelector('[data-auth-feedback]').textContent, /Đăng xuất thành công/);
  await signOut();
  assert.equal(logouts, 1); assert.equal(notifications.length, 2);
});

test('denied access and Google verification failures never become successful login', async () => {
  setup();
  for (const [code, status, message] of [['ACCESS_DENIED', 403, /chưa được cấp quyền/i], ['AUTH_VERIFICATION_UNAVAILABLE', 503, /Google/]]) {
    mockFetch(async () => reply({ code }, status));
    await renderGoogleButton('google-login');
    await callback(credential());
    assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
    assert.equal(logins, 0); assert.equal(isSigningIn(), false);
    assert.match(notifications.at(-1), message);
    assert.equal(notifications.includes('Đăng nhập thành công'), false);
  }
});

test('canceling pending login discards a late server success and old Google callbacks', async () => {
  setup();
  let resolve;
  mockFetch(() => new Promise(done => { resolve = done; }));
  await renderGoogleButton('google-login');
  const oldCallback = callback;
  const pending = callback(credential());
  await signOut();
  resolve(reply({ email: 'approved@example.com' }));
  await pending;
  await oldCallback(credential());
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false); assert.equal(logins, 0);
  assert.deepEqual(notifications, ['Đã hủy đăng nhập']);
});

test('expiry timer clears the session and displays expiry instead of manual logout success', async context => {
  setup();
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1800000000000 });
  mockFetch(async () => reply({ email: 'approved@example.com' }));
  await renderGoogleButton('google-login');
  await callback(credential(Date.now() + 60000));
  context.mock.timers.tick(60001);
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.equal(logouts, 1);
  assert.match(notifications.at(-1), /hết hạn/);
  assert.equal(notifications.includes('Đăng xuất thành công'), false);
});

test('a fresh page restores the server cookie without Google UI or a new login notification', async () => {
  setup();
  setSessionAuthenticated(false);
  const reloaded = await import('../js/auth.js?fresh-page');
  let verified = 0;
  reloaded.configureAuth({ mode: 'live', accessConfigured: true }, () => verified++);
  mockFetch(async (url, options) => {
    assert.equal(url, '/api/session'); assert.equal(options.method, undefined);
    assert.equal(options.credentials, 'same-origin'); assert.equal(options.headers.Authorization, undefined);
    return reply({ email: 'approved@example.com' });
  });
  try {
    assert.equal(await reloaded.restoreSession(), true);
    assert.equal(reloaded.isSignedIn(), true); assert.equal(hasToken(), true);
    assert.equal(verified, 1); assert.deepEqual(notifications, []);
    assert.equal(document.querySelector('#profile-name').textContent, 'approved@example.com');
  } finally { await reloaded.signOut(); }
});

test('temporary restore failure can retry without treating the session as expired', async () => {
  setup();
  mockFetch(async () => reply({ code: 'NETWORK' }, 503));
  assert.equal(await restoreSession(), false);
  assert.equal(isSignedIn(), false); assert.equal(logouts, 0);
  mockFetch(async () => reply({ email: 'approved@example.com' }));
  assert.equal(await restoreSession(), true);
  assert.equal(isSignedIn(), true); assert.equal(logins, 1);
});

test('failed server logout is reported and reload retries logout before restoring any session', async () => {
  setup();
  const memory = new Map();
  globalThis.sessionStorage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  mockFetch(async () => reply({ email: 'approved@example.com' }));
  await renderGoogleButton('google-login'); await callback(credential());
  let gets = 0;
  globalThis.fetch = async (url, options) => {
    if (options.method !== 'DELETE') gets++;
    throw new Error('offline');
  };
  await signOut();
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.match(notifications.at(-1), /Chưa xác nhận được đăng xuất/);
  assert.equal(notifications.includes('Đăng xuất thành công'), false);
  assert.equal(await restoreSession(), false);
  assert.equal(gets, 0); assert.equal(memory.get('vnhr.session.logoutPending'), '1');
  globalThis.fetch = async (url, options) => { assert.equal(options.method, 'DELETE'); return reply({ signedOut: true }); };
  assert.equal(await restoreSession(), false);
  assert.equal(memory.has('vnhr.session.logoutPending'), false);
  assert.equal(isSignedIn(), false);
});
