import { setSessionAuthenticated, verifySession, getSession, endSession } from './api.js';
import { toast, escapeHtml as e, icon } from './utils.js';
import { getLocale, localize, zh } from './i18n.js';
import { taskConnectionStrip } from './task-connection.js';
let runtime;
let onLogin;
let onLogout;
let scriptPromise;
let expiryTimer;
let signedIn = false;
let authenticating = false;
let email = '';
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
    name.toggleAttribute('data-user-content', signedIn);
    name.textContent = signedIn ? email : '人力资源团队';
    name.title = signedIn ? email : '';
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
    localize(account);
  }
  document.querySelectorAll('[data-auth-feedback]').forEach(element => {
    element.hidden = !feedback;
    element.className = `auth-feedback ${feedback?.tone || ''}`;
    element.setAttribute('role', feedback?.tone === 'error' ? 'alert' : 'status');
    element.innerHTML = feedback ? `${icon(feedback.tone === 'success' ? 'check-circle' : feedback.tone === 'error' ? 'exclamation-circle' : 'hourglass-split')} <span>${e(feedback.message)}</span>` : '';
    localize(element);
  });
}
function authChanged() {
  refreshAuthUI();
  window.dispatchEvent(new CustomEvent('auth-changed'));
}
async function loadGoogle() {
  if (window.google?.accounts?.id) return;
  if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
    const timeout = setTimeout(() => { script.remove(); scriptPromise = null; reject(new Error('无法加载 Google 登录，请检查网络后重新打开设置')); }, 15000);
    script.onload = () => { clearTimeout(timeout); resolve(); };
    script.onerror = () => { clearTimeout(timeout); scriptPromise = null; reject(new Error('无法加载 Google 登录，请检查网络后重新打开设置')); };
    document.head.append(script);
  });
  await scriptPromise;
}
export async function signOut(reason = 'manual') {
  const hadSession = signedIn;
  const wasAuthenticating = authenticating;
  if (signingOut) return logoutRequest;
  generation++;
  authRequest?.abort();
  signedIn = false; authenticating = false; email = ''; setSessionAuthenticated(false); clearTimeout(expiryTimer);
  window.google?.accounts?.id?.disableAutoSelect();
  if (!hadSession && !wasAuthenticating) return;
  signingOut = true; markLogoutPending(true);
  const message = reason === 'manual' ? (hadSession ? '已成功退出登录' : '已取消登录') : (zh.errors[reason] || zh.errors.SESSION_EXPIRED);
  feedback = { tone: reason === 'manual' ? 'pending' : 'error', message: reason === 'manual' ? '正在退出登录…' : message };
  window.bootstrap.Modal.getInstance(document.querySelector('#settings-modal'))?.hide();
  onLogout?.();
  authChanged();
  if (reason !== 'manual') toast(message);
  try {
    logoutRequest = endSession();
    await logoutRequest;
    markLogoutPending(false);
    feedback = { tone: reason === 'manual' ? 'success' : 'error', message };
    if (reason === 'manual') toast(message);
  } catch {
    feedback = { tone: 'error', message: '无法确认服务器已退出登录，请检查网络后重试' };
    toast(feedback.message);
  } finally { signingOut = false; authChanged(); }
}
function applySession(session) {
  setSessionAuthenticated(true); signedIn = true; authenticating = false; email = session.email; feedback = null;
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
async function acceptCredential(response) {
  if (signedIn || authenticating || signingOut) return;
  const attempt = ++generation;
  authenticating = true;
  feedback = { tone: 'pending', message: '正在验证登录，请稍候…' };
  authChanged();
  authRequest = new AbortController();
  try {
    if (typeof response?.credential !== 'string' || !response.credential) throw { code: 'INVALID_ID_TOKEN' };
    const session = await verifySession(response.credential, authRequest.signal);
    if (attempt !== generation) return;
    markLogoutPending(false);
    window.bootstrap.Modal.getInstance(document.querySelector('#settings-modal'))?.hide();
    applySession(session);
    toast('登录成功');
  } catch (error) {
    if (attempt !== generation) return;
    authenticating = false; signedIn = false; email = ''; setSessionAuthenticated(false);
    feedback = { tone: 'error', message: zh.errors[error?.code] || zh.errors.INVALID_ID_TOKEN };
    authChanged();
    toast(feedback.message);
  }
}
export async function renderGoogleButton(targetId) {
  const target = document.getElementById(targetId);
  if (!target || signedIn || authenticating || signingOut || runtime?.mode !== 'live' || !runtime.clientId || !runtime.accessConfigured) return;
  try {
    await loadGoogle();
    if (!target.isConnected || signedIn || authenticating || signingOut) return;
    const buttonGeneration = generation;
    window.google.accounts.id.initialize({ client_id: runtime.clientId, auto_select: false, callback: response => {
      if (target.isConnected && buttonGeneration === generation) return acceptCredential(response);
    } });
    window.google.accounts.id.renderButton(target, { theme: 'outline', size: 'large', text: 'signin_with', locale: getLocale() === 'vi-VN' ? 'vi' : 'zh_CN' });
  } catch (error) { if (target.isConnected) { target.textContent = error.message; localize(target); } }
}
export function loginWall(purpose = 'recruitment') {
  return `<section class="login-wall">${icon('shield-lock')}<h2>${purpose === 'tasks' ? '登录以管理团队任务' : '登录以查看招聘数据'}</h2><p>${runtime?.accessConfigured ? '请使用已获授权的 Google 账号登录。访问权限由服务器逐次验证。' : '管理员尚未完成 Google 登录与账号白名单配置。配置完成后即可安全读取招聘数据。'}</p>${authFeedback()}<div id="google-login"></div><button class="btn btn-light mt-3" data-action="settings">查看连接设置</button></section>`;
}
function authFeedback() {
  return `<div data-auth-feedback class="auth-feedback ${feedback?.tone || ''}" role="${feedback?.tone === 'error' ? 'alert' : 'status'}"${feedback ? '' : ' hidden'}>${feedback ? e(feedback.message) : ''}</div>`;
}
export function settingsContent(sync) {
  const demo = runtime?.mode === 'demo';
  const account = demo ? '<p>示例模式无需登录；正式数据需要 Google 登录及服务端授权。</p>'
    : signedIn ? `<p class="account-email" data-user-content>${e(email)}</p><p>已通过服务端授权</p><button class="btn btn-outline-danger btn-sm" id="sign-out">${icon('box-arrow-right')} 退出登录</button>`
      : authenticating ? `${authFeedback()}<button class="btn btn-light btn-sm" id="sign-out">取消登录</button>`
        : `<p>请使用获授权的 Google 账号登录。</p>${authFeedback()}<div id="google-settings-login"></div>`;
  return `<section class="setting-section"><div class="setting-label">DATA CONNECTION</div><h3>${demo ? '示例工作区' : runtime?.mode === 'live' ? 'Google Sheets · 只读连接' : '连接状态不可用'}</h3><p>${demo ? '当前展示明确标记的示例数据。管理员配置服务器环境变量与列映射后，再启用真实数据模式。' : '只有服务器白名单中的 Google 账号可读取数据；Google Sheets 无需公开共享。'}</p><div class="info-note">自动同步间隔：${Math.round(sync.interval / 1000)} 秒<br>时区：越南时间（UTC+7）<br>招聘数据仅保留在当前页面内存中。</div></section>
    <section class="setting-section"><h3>账户与访问</h3>${account}</section>
    <section class="setting-section"><h3>管理员配置</h3><p>请按照项目 README 配置服务端变量、Spreadsheet ID、工作表名称及列映射。DL 与 IDL 可使用同一文件的不同工作表，也可分别连接两个文件。</p></section>
    <section class="setting-section"><h3>团队任务</h3>${taskConnectionStrip()}<p>共享任务保存在 Firebase，关闭网页后仍会保留；其他在线成员会自动收到更改。示例模式仍使用浏览器本地数据。</p></section>`;
}
