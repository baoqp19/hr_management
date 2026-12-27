import { setSessionAuthenticated, verifySession, getSession, endSession } from './api.js';
import { toast, escapeHtml as e, icon } from './utils.js';
import { t, localize, zh } from './i18n.js';
let runtime;
let onLogin;
let onLogout;
let expiryTimer;
let signedIn = false;
let authenticating = false;
let generation = 0;
let feedback = null;
let signingOut = false;
let authRequest;
let logoutRequest;
const logoutKey = 'vnhr.session.logoutPending';
function logoutPending() { try { return globalThis.sessionStorage?.getItem(logoutKey) === '1'; } catch { return false; } }
function markLogoutPending(value) { try { if (value) globalThis.sessionStorage?.setItem(logoutKey, '1'); else globalThis.sessionStorage?.removeItem(logoutKey); } catch { /* Server cookie remains authoritative. */ } }
export function configureAuth(config, login, logout) { runtime = config; onLogin = login; onLogout = logout; }
export const isSignedIn = () => signedIn;
export const isSigningIn = () => authenticating || signingOut;
export function refreshAuthUI() {
  const name = document.querySelector('#profile-name');
  if (name) {
    name.textContent = '人力资源团队';
    name.title = '';
    localize(name);
  }
  const role = document.querySelector('#profile-role');
  if (role) {
    role.textContent = runtime?.mode === 'demo' ? '示例工作区' : signingOut ? '正在退出登录…' : authenticating ? '正在验证登录，请稍候…' : signedIn ? '已通过服务端授权' : '尚未登录';
    localize(role);
  }
  const account = document.querySelector('#account-action');
  if (account) {
    account.hidden = runtime?.mode !== 'live';
    const label = signingOut ? '正在退出登录…' : authenticating ? '取消登录' : signedIn ? '退出登录' : '登录';
    account.disabled = signingOut;
    account.innerHTML = `${icon(authenticating || signedIn ? 'box-arrow-right' : 'person-circle')} <span>${label}</span>`;
    account.setAttribute('aria-label', label);
    account.setAttribute('title', label);
    localize(account);
  }
  document.querySelectorAll('[data-auth-feedback]').forEach(element => {
    const current = feedback?.tone === 'success' ? null : feedback;
    element.hidden = !current;
    element.className = `auth-feedback ${current?.tone || ''}`;
    element.setAttribute('role', current?.tone === 'error' ? 'alert' : 'status');
    element.innerHTML = feedbackContent(current);
    localize(element);
  });
}
function authChanged() {
  refreshAuthUI();
  window.dispatchEvent(new CustomEvent('auth-changed'));
}
export async function signOut(reason = 'manual') {
  const hadSession = signedIn;
  const wasAuthenticating = authenticating;
  if (signingOut) return logoutRequest;
  generation++;
  authRequest?.abort();
  signedIn = false; authenticating = false; setSessionAuthenticated(false); clearTimeout(expiryTimer);
  if (!hadSession && !wasAuthenticating) return;
  signingOut = true; markLogoutPending(true);
  const message = reason === 'manual' ? (hadSession ? '已成功退出登录' : '已取消登录') : (zh.errors[reason] || zh.errors.SESSION_EXPIRED);
  feedback = { tone: reason === 'manual' ? 'pending' : 'error', message: reason === 'manual' ? (hadSession ? '正在退出登录…' : '正在取消登录…') : message };
  window.bootstrap.Modal.getInstance(document.querySelector('#settings-modal'))?.hide();
  onLogout?.();
  authChanged();
  if (reason === 'manual') toast(feedback.message, {tone:'pending'});
  else toast(message, {tone:'error', title:'需要重新登录'});
  try {
    logoutRequest = endSession();
    await logoutRequest;
    markLogoutPending(false);
    feedback = { tone: reason === 'manual' ? 'success' : 'error', message };
    if (reason === 'manual') toast(message, {tone:'success'});
  } catch {
    feedback = { tone: 'error', message: '无法确认服务器已退出登录，请检查网络后重试' };
    toast(feedback.message, {tone:'error', title:'退出登录未完成'});
  } finally { signingOut = false; authChanged(); }
}
function applySession(session) {
  setSessionAuthenticated(true); signedIn = true; authenticating = false; feedback = null;
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(() => signOut('SESSION_EXPIRED'), session.expiresAt - Date.now());
  authChanged(); onLogin?.();
}
export async function restoreSession() {
  if (runtime?.mode !== 'live' || !runtime.accessConfigured || signedIn || authenticating || signingOut) return false;
  const attempt = ++generation;
  authenticating = true;
  feedback = { tone: 'pending', message: '正在恢复登录状态…' };
  authRequest = new AbortController();
  authChanged();
  try {
    if (logoutPending()) {
      await endSession(authRequest.signal);
      if (attempt !== generation) return false;
      markLogoutPending(false); feedback = null;
      return false;
    }
    const session = await getSession(authRequest.signal);
    if (attempt !== generation) return false;
    applySession(session);
    return true;
  } catch (error) {
    if (attempt !== generation) return false;
    setSessionAuthenticated(false);
    feedback = error.code === 'SIGN_IN_REQUIRED' ? null : { tone: 'error', message: logoutPending() ? '无法确认服务器已退出登录，请检查网络后重试' : zh.errors[error.code] || zh.errors.NETWORK };
    return false;
  } finally {
    if (attempt === generation) { authenticating = false; authChanged(); }
  }
}
export async function unlockWithPin(pin) {
  if (signedIn || authenticating || signingOut) return;
  const attempt = ++generation;
  authenticating = true;
  feedback = { tone: 'pending', verifyingPin: true, message: '确认中~' };
  authChanged();
  authRequest = new AbortController();
  try {
    const length = runtime?.pinLength || 6;
    if (typeof pin !== 'string' || !new RegExp(`^\\d{${length}}$`).test(pin)) throw { code: 'INVALID_PIN' };
    const session = await verifySession(pin, authRequest.signal);
    if (attempt !== generation) return;
    markLogoutPending(false);
    window.bootstrap.Modal.getInstance(document.querySelector('#settings-modal'))?.hide();
    applySession(session);
    toast('登录成功', {tone:'success'});
  } catch (error) {
    if (attempt !== generation) return;
    authenticating = false; signedIn = false; setSessionAuthenticated(false);
    const message = error?.code === 'PIN_RATE_LIMITED' && error.retryAfter
      ? `尝试次数过多，请在 ${error.retryAfter} 秒后重试`
      : zh.errors[error?.code] || zh.errors.INVALID_PIN;
    feedback = { tone: 'error', message };
    authChanged();
    toast(feedback.message, {tone:'error', title:'登录失败'});
  }
}
export function renderPinForm(targetId) {
  const target = document.getElementById(targetId);
  if (!target || signedIn || runtime?.mode !== 'live' || !runtime.accessConfigured) return;
  const length = runtime.pinLength || 6;
  const disabled = authenticating || signingOut ? ' disabled' : '';
  target.innerHTML = `<form class="pin-form"><div class="pin-label-row"><label class="form-label" for="${targetId}-input">${e(t('数字密码'))}</label><span id="${targetId}-hint">${t('{count} 位数字', {count:length})}</span></div><input id="${targetId}-input" data-pin-input class="form-control" type="text" inputmode="numeric" autocomplete="current-password" minlength="${length}" maxlength="${length}" pattern="[0-9]{${length}}" aria-describedby="${targetId}-hint" required placeholder="${e(t('请输入密码'))}"${disabled}><button class="btn btn-primary w-100" type="submit"${disabled}>${icon('box-arrow-in-right')} <span>${t('进入工作台')}</span></button></form>`;
  const form = target.querySelector('form');
  const attempt = generation;
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.isConnected || attempt !== generation || authenticating || signingOut) return;
    const input = form.querySelector('input');
    const pin = input.value;
    input.value = '';
    return unlockWithPin(pin);
  });
}
export function loginWall(purpose = 'recruitment') {
  if (purpose === 'visas') return `<section class="login-wall">${icon('shield-lock')}<h2>输入密码以管理中干签证</h2><p>输入共享数字密码即可进入工作台。</p>${authFeedback()}<div id="pin-login"></div></section>`;
  return `<section class="login-wall">${icon('shield-lock')}<h2>${purpose === 'tasks' ? '输入密码以管理团队任务' : purpose === 'modules' ? '输入密码以管理培训及员工关系' : '输入密码以查看招聘数据'}</h2><p>${runtime?.accessConfigured ? '输入共享数字密码即可进入工作台。' : '暂时无法登录，请联系管理员。'}</p>${authFeedback()}<div id="pin-login"></div></section>`;
}
function feedbackContent(current) {
  if (!current) return '';
  if (current.verifyingPin) {
    return `<div class="pin-verification" data-no-translate lang="zh-CN"><img src="assets/images/mascot-waving.png" alt=""><strong>${e(current.message)}</strong></div>`;
  }
  return `${icon(current.tone === 'error' ? 'exclamation-circle' : 'hourglass-split')} <span>${e(current.message)}</span>`;
}
function authFeedback() {
  const current = feedback?.tone === 'success' ? null : feedback;
  return `<div data-auth-feedback class="auth-feedback ${current?.tone || ''}" role="${current?.tone === 'error' ? 'alert' : 'status'}"${current ? '' : ' hidden'}>${feedbackContent(current)}</div>`;
}
export function settingsContent() {
  const demo = runtime?.mode === 'demo';
  const available = runtime?.mode === 'live' && runtime.accessConfigured;
  const title = demo ? '示例工作区' : signedIn ? '已登录' : 'VN-HR工作台';
  const description = demo ? '示例模式无需密码；正式数据需要输入访问密码。' : signedIn ? '可以查看和更新团队数据。' : available ? '输入密码即可进入团队工作台。' : '暂时无法登录，请联系管理员。';
  const content = demo ? `<button class="btn btn-primary w-100 account-panel-action" data-bs-dismiss="modal">${t('继续浏览')}</button>`
    : signedIn ? `<button class="btn btn-outline-danger w-100 account-panel-action" id="sign-out">${icon('box-arrow-right')}<span>${t('退出登录')}</span></button>`
      : `${authFeedback()}${available ? `<div id="pin-settings-login"></div>` : ''}${authenticating ? `<button class="btn btn-light w-100 account-cancel" id="sign-out">${t('取消登录')}</button>` : ''}`;
  return `<section class="account-panel"><div class="account-mark" aria-hidden="true">${icon(signedIn ? 'person-check' : 'shield-lock')}</div><h3>${e(t(title))}</h3><p>${t(description)}</p>${content}</section>`;
}
