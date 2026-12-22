import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { configureAuth, isSignedIn, isSigningIn, renderPinForm, unlockWithPin, signOut, settingsContent, loginWall, refreshAuthUI, restoreSession } from '../js/auth.js';
import { hasToken, setSessionAuthenticated } from '../js/api.js';
import { setLocale, localize } from '../js/i18n.js';

const originalFetch = globalThis.fetch;
let notifications, notices, logins, logouts;
function setup() {
  globalThis.document = parseHTML('<html><body><strong id="profile-name"></strong><small id="profile-role"></small><button id="account-action"></button><div id="pin-login"></div><div id="settings-modal"></div><div id="app-toast"><span id="toast-icon"></span><strong id="toast-title" hidden></strong><span id="toast-message"></span></div></body></html>').document;
  globalThis.window = new EventTarget();
  notifications = []; notices = []; logins = 0; logouts = 0;
  let toastInstance;
  window.bootstrap = {
    Modal: { getInstance: () => ({ hide() {} }) },
    Toast: {
      getInstance:()=>toastInstance,
      getOrCreateInstance:(element, options)=>toastInstance ||= {
        dispose(){toastInstance=undefined;},
        show(){notifications.push(document.querySelector('#toast-message').textContent);notices.push({tone:element.dataset.tone,role:element.getAttribute('role'),title:document.querySelector('#toast-title').textContent,...options});},
      },
    },
  };
  configureAuth({ mode: 'live', pinLength: 8, accessConfigured: true }, () => logins++, () => logouts++);
  setLocale('vi-VN');
  refreshAuthUI();
}
function reply(body, status = 200) { return { ok: status === 200, status, json: async () => body.authenticated ? { expiresAt: Date.now() + 60000, ...body } : body }; }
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

test('PIN login waits for server authorization and logout notifies once', async () => {
  setup();
  let resolve;
  mockFetch((url, options) => {
    assert.equal(url, '/api/session');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(JSON.parse(options.body).pin, '48261937');
    assert.equal(options.headers['Content-Type'], 'application/json');
    return new Promise(done => { resolve = done; });
  });
  document.querySelector('#pin-login').outerHTML = loginWall();
  renderPinForm('pin-login');
  const pending = unlockWithPin('48261937');
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.equal(isSigningIn(), true); assert.equal(logins, 0);
  assert.match(document.querySelector('#profile-role').textContent, /Đang xác thực/);
  const status = document.querySelector('.login-wall [data-auth-feedback]');
  assert.equal(status.getAttribute('role'),'status');
  assert.equal(status.querySelector('img').getAttribute('src'),'assets/images/mascot-waving.png');
  assert.equal(status.textContent,'确认中~');
  assert.equal(status.querySelector('i'),null);
  assert.deepEqual(notices,[]);
  assert.equal(notifications.includes('Đăng nhập thành công'),false);
  resolve(reply({ authenticated: true }));
  await pending;
  assert.equal(isSignedIn(), true); assert.equal(hasToken(), true); assert.equal(logins, 1);
  assert.equal(document.querySelector('#profile-name').textContent, 'Đội ngũ nhân sự');
  assert.equal(status.querySelector('img'),null);
  assert.deepEqual(notifications, ['Đăng nhập thành công']);
  assert.equal(notices.at(-1).tone,'success'); assert.equal(notices.at(-1).autohide,true);
  assert.equal(settingsContent({ interval: 60000 }).includes('Google 账号'), false);
  await signOut();
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false); assert.equal(logouts, 1);
  assert.equal(document.querySelector('#account-action').textContent.trim(), 'Đăng nhập');
  assert.equal(document.querySelector('#profile-role').textContent, 'Chưa đăng nhập');
  assert.deepEqual(notifications, ['Đăng nhập thành công', 'Đang đăng xuất…', 'Đăng xuất thành công']);
  assert.equal(notices.at(-1).tone,'success'); assert.equal(notices.at(-1).autohide,true);
  assert.equal(settingsContent({ interval: 60000 }).includes('approved@example.com'), false);
  const wall = parseHTML(`<html><body>${loginWall()}</body></html>`).document;
  localize(wall);
  assert.equal(wall.querySelector('[data-auth-feedback]').hidden, true);
  assert.equal(wall.querySelector('[data-auth-feedback]').textContent, '');
  await signOut();
  assert.equal(logouts, 1); assert.equal(notifications.length, 3);
});

test('wrong PIN, throttling and verification outages never become successful login', async () => {
  setup();
  for (const [code, status, message] of [['INVALID_PIN', 401, /Mật khẩu chưa đúng/], ['PIN_RATE_LIMITED', 429, /quá nhiều lần/], ['AUTH_UNAVAILABLE', 503, /mật khẩu/]]) {
    mockFetch(async () => reply({ code }, status));
    renderPinForm('pin-login');
    await unlockWithPin('48261937');
    assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
    assert.equal(logins, 0); assert.equal(isSigningIn(), false);
    assert.match(notifications.at(-1), message);
    assert.equal(notices.at(-1).tone,'error'); assert.equal(notices.at(-1).role,'alert');
    assert.equal(notices.at(-1).title,'Đăng nhập chưa thành công');
    assert.equal(notifications.includes('Đăng nhập thành công'), false);
  }
});

test('PIN throttle notice shows remaining seconds from the server', async () => {
  setup();
  mockFetch(async () => ({...reply({code:'PIN_RATE_LIMITED'},429),headers:new Headers({'Retry-After':'73'})}));
  await unlockWithPin('48261937');
  assert.match(notifications.at(-1), /73 giây/);
});

test('canceling pending PIN login discards a late server success', async () => {
  setup();
  let resolve;
  mockFetch(() => new Promise(done => { resolve = done; }));
  renderPinForm('pin-login');
  const pending = unlockWithPin('48261937');
  document.querySelector('#settings-modal').innerHTML = settingsContent();
  renderPinForm('pin-settings-login');
  localize(document);
  assert.equal(document.querySelector('#settings-modal .pin-verification').textContent,'确认中~');
  assert.ok(document.querySelector('#settings-modal .pin-verification img'));
  assert.equal(document.querySelector('#pin-settings-login input').disabled, true);
  assert.equal(document.querySelector('#pin-settings-login [type="submit"]').disabled, true);
  assert.ok(document.querySelector('#settings-modal #sign-out'));
  await signOut();
  resolve(reply({ authenticated: true }));
  await pending;
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false); assert.equal(logins, 0);
  assert.equal(document.querySelector('.pin-verification'),null);
  assert.deepEqual(notifications, ['Đang hủy đăng nhập…', 'Đã hủy đăng nhập']);
});

test('expiry timer clears the session and displays expiry instead of manual logout success', async context => {
  setup();
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1800000000000 });
  mockFetch(async () => reply({ authenticated: true }));
  renderPinForm('pin-login');
  await unlockWithPin('48261937');
  context.mock.timers.tick(60001);
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.equal(logouts, 1);
  assert.match(notifications.at(-1), /hết hạn/);
  assert.equal(notifications.includes('Đăng xuất thành công'), false);
});

test('a fresh page restores the server cookie without reentering the PIN or a login notification', async () => {
  setup();
  setSessionAuthenticated(false);
  const reloaded = await import('../js/auth.js?fresh-page');
  let verified = 0;
  reloaded.configureAuth({ mode: 'live', accessConfigured: true }, () => verified++);
  mockFetch(async (url, options) => {
    assert.equal(url, '/api/session'); assert.equal(options.method, undefined);
    assert.equal(options.credentials, 'same-origin'); assert.equal(options.headers.Authorization, undefined);
    return reply({ authenticated: true });
  });
  try {
    assert.equal(await reloaded.restoreSession(), true);
    assert.equal(reloaded.isSignedIn(), true); assert.equal(hasToken(), true);
    assert.equal(verified, 1); assert.deepEqual(notifications, []);
    assert.equal(document.querySelector('#profile-name').textContent, 'Đội ngũ nhân sự');
  } finally { await reloaded.signOut(); }
});

test('temporary restore failure can retry without treating the session as expired', async () => {
  setup();
  mockFetch(async () => reply({ code: 'NETWORK' }, 503));
  assert.equal(await restoreSession(), false);
  assert.equal(isSignedIn(), false); assert.equal(logouts, 0);
  mockFetch(async () => reply({ authenticated: true }));
  assert.equal(await restoreSession(), true);
  assert.equal(isSignedIn(), true); assert.equal(logins, 1);
});

test('failed server logout is reported and reload retries logout before restoring any session', async () => {
  setup();
  const memory = new Map();
  globalThis.sessionStorage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  mockFetch(async () => reply({ authenticated: true }));
  renderPinForm('pin-login'); await unlockWithPin('48261937');
  let gets = 0;
  globalThis.fetch = async (url, options) => {
    if (options.method !== 'DELETE') gets++;
    throw new Error('offline');
  };
  await signOut();
  assert.equal(isSignedIn(), false); assert.equal(hasToken(), false);
  assert.match(notifications.at(-1), /Chưa xác nhận được đăng xuất/);
  assert.equal(notices.at(-1).tone,'error'); assert.equal(notices.at(-1).title,'Đăng xuất chưa hoàn tất');
  assert.equal(notifications.includes('Đăng xuất thành công'), false);
  assert.equal(await restoreSession(), false);
  assert.equal(gets, 0); assert.equal(memory.get('vnhr.session.logoutPending'), '1');
  globalThis.fetch = async (url, options) => { assert.equal(options.method, 'DELETE'); return reply({ signedOut: true }); };
  assert.equal(await restoreSession(), false);
  assert.equal(memory.has('vnhr.session.logoutPending'), false);
  assert.equal(isSignedIn(), false);
});

test('logout remains pending until the server confirms signedOut and malformed acknowledgements show an error', async () => {
  setup();
  mockFetch(async()=>reply({authenticated:true}));
  await unlockWithPin('48261937');
  let finish;
  globalThis.fetch=()=>new Promise(resolve=>{finish=resolve;});
  const pending=signOut();
  assert.equal(isSigningIn(),true);
  assert.equal(notices.at(-1).tone,'pending');assert.equal(notices.at(-1).autohide,false);
  assert.equal(notifications.includes('Đăng xuất thành công'),false);
  finish(reply({signedOut:false})); await pending;
  assert.equal(isSigningIn(),false);
  assert.equal(notices.at(-1).tone,'error');assert.equal(notices.at(-1).autohide,true);
  assert.equal(notices.at(-1).title,'Đăng xuất chưa hoàn tất');
  assert.equal(notifications.includes('Đăng xuất thành công'),false);
});

test('PIN input is visible, validates its length, clears immediately and never enters browser storage', async () => {
  setup();
  renderPinForm('pin-login');
  const input = document.querySelector('[data-pin-input]');
  assert.equal(input.type, 'text');
  assert.equal(input.getAttribute('maxlength'), '8');
  assert.equal(input.getAttribute('inputmode'), 'numeric');
  assert.equal(document.querySelector('script'), null);
  let calls = 0;
  mockFetch(async () => { calls++; return reply({ authenticated: true }); });
  await unlockWithPin('123456');
  assert.equal(calls, 0);
  assert.equal(isSignedIn(), false);
  renderPinForm('pin-login');
  const form = document.querySelector('form');
  form.querySelector('input').value = '48261937';
  form.dispatchEvent(new document.defaultView.Event('submit', { cancelable: true }));
  assert.equal(form.querySelector('input').value, '');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(isSignedIn(), true);
  assert.equal(document.body.innerHTML.includes('48261937'), false);
});

test('compact login dialog keeps credentials and errors visible without technical panels or duplicate logout messages', async () => {
  setup();
  const modal=document.querySelector('#settings-modal');
  modal.innerHTML=settingsContent(); renderPinForm('pin-settings-login'); localize(modal);
  assert.ok(modal.querySelector('.account-panel'));
  assert.equal(modal.querySelectorAll('form').length,1);
  assert.doesNotMatch(modal.textContent,/Google Sheets|Firebase|README|DATA CONNECTION|UTC/);
  const input=modal.querySelector('[data-pin-input]');
  assert.equal(input.type,'text'); assert.equal(input.getAttribute('maxlength'),'8');
  assert.match(modal.querySelector('#pin-settings-login-hint').textContent,/8 chữ số/);
  assert.equal(modal.querySelector('[data-auth-feedback]').hidden,true);
  mockFetch(async()=>reply({code:'INVALID_PIN'},401));
  await unlockWithPin('48261937');
  assert.equal(modal.querySelector('[data-auth-feedback]').hidden,false);
  assert.match(modal.querySelector('[data-auth-feedback]').textContent,/Mật khẩu chưa đúng/);
  mockFetch(async()=>reply({authenticated:true})); await unlockWithPin('48261937');
  modal.innerHTML=settingsContent(); localize(modal);
  assert.equal(modal.querySelector('[data-pin-input], #pin-settings-login'),null);
  assert.ok(modal.querySelector('#sign-out')); assert.match(modal.textContent,/Đã đăng nhập/);
  await signOut();
  modal.innerHTML=settingsContent(); refreshAuthUI();
  assert.equal(modal.querySelector('[data-auth-feedback]').hidden,true);
  assert.equal(modal.querySelector('[data-auth-feedback]').textContent,'');
});

test('demo and unavailable access show concise messages without a working PIN form', () => {
  setup();
  configureAuth({mode:'demo'});
  const demo=parseHTML(`<html><body>${settingsContent()}</body></html>`).document;
  localize(demo);
  assert.equal(demo.querySelector('#pin-settings-login'),null);
  assert.match(demo.querySelector('[data-bs-dismiss="modal"]').textContent,/Tiếp tục xem/);
  configureAuth({mode:'live',accessConfigured:false});
  const unavailable=parseHTML(`<html><body>${settingsContent()}</body></html>`).document;
  localize(unavailable);
  assert.equal(unavailable.querySelector('#pin-settings-login'),null);
  assert.match(unavailable.body.textContent,/liên hệ quản trị viên/);
});
