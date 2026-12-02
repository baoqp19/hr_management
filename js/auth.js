import { setToken } from './api.js';
import { toast, escapeHtml as e, icon } from './utils.js';
import { getLocale, localize } from './i18n.js';
let runtime;
let onLogin;
let onLogout;
let scriptPromise;
let expiryTimer;
let signedIn = false;
export function configureAuth(config, login, logout) { runtime = config; onLogin = login; onLogout = logout; }
export const isSignedIn = () => signedIn;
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
export function signOut() {
  signedIn = false; setToken(null); clearTimeout(expiryTimer);
  window.google?.accounts?.id?.disableAutoSelect();
  document.querySelector('#profile-name').textContent = '人力资源团队';
  document.querySelector('#profile-role').textContent = '尚未登录';
  onLogout?.();
}
export async function renderGoogleButton(targetId) {
  const target = document.getElementById(targetId);
  if (!target || runtime?.mode !== 'live' || !runtime.clientId || !runtime.accessConfigured) return;
  try {
    await loadGoogle();
    if (!target.isConnected) return;
    window.google.accounts.id.initialize({ client_id: runtime.clientId, auto_select: false, callback: response => {
      try {
        const encoded = response.credential.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
        const payload = JSON.parse(atob(encoded));
        const remaining = Number(payload.exp) * 1000 - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0) throw new Error();
        setToken(response.credential); signedIn = true;
        document.querySelector('#profile-name').textContent = payload.email || 'Google 账号';
        document.querySelector('#profile-role').textContent = '待服务器验证授权';
        clearTimeout(expiryTimer); expiryTimer = setTimeout(signOut, remaining);
        const modal = window.bootstrap.Modal.getInstance(document.querySelector('#settings-modal'));
        modal?.hide();
        onLogin?.();
      } catch { toast('登录凭证无效，请重新登录'); }
    } });
    window.google.accounts.id.renderButton(target, { theme: 'outline', size: 'large', text: 'signin_with', locale: getLocale() === 'vi-VN' ? 'vi' : 'zh_CN' });
  } catch (error) { if (target.isConnected) { target.textContent = error.message; localize(target); } }
}
export function loginWall() {
  return `<section class="login-wall">${icon('shield-lock')}<h2>登录以查看招聘数据</h2><p>${runtime?.accessConfigured ? '请使用已获授权的 Google 账号登录。访问权限由服务器逐次验证。' : '管理员尚未完成 Google 登录与账号白名单配置。配置完成后即可安全读取招聘数据。'}</p><div id="google-login"></div><button class="btn btn-light mt-3" data-action="settings">查看连接设置</button></section>`;
}
export function settingsContent(sync) {
  const demo = runtime?.mode === 'demo';
  return `<section class="setting-section"><div class="setting-label">DATA CONNECTION</div><h3>${demo ? '示例工作区' : runtime?.mode === 'live' ? 'Google Sheets · 只读连接' : '连接状态不可用'}</h3><p>${demo ? '当前展示明确标记的示例数据。管理员配置服务器环境变量与列映射后，再启用真实数据模式。' : '只有服务器白名单中的 Google 账号可读取数据；Google Sheets 无需公开共享。'}</p><div class="info-note">自动同步间隔：${Math.round(sync.interval / 1000)} 秒<br>时区：越南时间（UTC+7）<br>招聘数据仅保留在当前页面内存中。</div></section><section class="setting-section"><h3>账户与访问</h3>${demo ? '<p>示例模式无需登录；正式数据需要 Google 登录及服务端授权。</p>' : signedIn ? '<p>已提交 Google 登录凭证，数据权限由服务器验证。</p><button class="btn btn-light btn-sm" id="sign-out">退出登录</button>' : '<p>请使用获授权的 Google 账号登录。</p><div id="google-settings-login"></div>'}</section><section class="setting-section"><h3>管理员配置</h3><p>请按照项目 README 配置服务端变量、Spreadsheet ID、工作表名称及列映射。DL 与 IDL 可使用同一文件的不同工作表，也可分别连接两个文件。</p></section><section class="setting-section"><h3>本地任务</h3><p>任务为阶段一示例功能，仅保存于当前浏览器。建议定期导出 CSV；请勿录入敏感人事信息。</p></section>`;
}
