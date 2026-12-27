import { appConfig } from '../config/app.config.js';
import { vi } from './locales/vi.js';
const authenticationErrors = {
  INVALID_PIN: '密码不正确，请重新输入',
  PIN_RATE_LIMITED: '尝试次数过多，请稍后再试',
  AUTH_UNAVAILABLE: '暂时无法验证密码，请稍后重试',
  INVALID_SESSION: '会话无效，请重新输入密码',
  SESSION_NOT_CONFIGURED: '服务器登录会话尚未配置，请联系管理员',
  INVALID_ORIGIN: '请求来源无效，请从应用页面重试',
  TASKS_NOT_CONFIGURED: '共享任务数据库尚未配置，请联系管理员',
  TASKS_PERMISSION_DENIED: '服务器没有 Firebase 数据库访问权限，请联系管理员',
  TASKS_UNAVAILABLE: '暂时无法连接任务数据库，更改尚未保存，请重试',
  INVALID_TASK: '任务内容无效，请检查后重试',
  INVALID_TASK_DATA: '任务数据格式无效，请联系管理员',
  TASK_CONFLICT: '此任务已被其他成员修改，请重新打开任务后再保存',
  TASK_NOT_FOUND: '此任务已被删除，请刷新任务列表',
  AUTH_VERIFICATION_UNAVAILABLE: '暂时无法连接 Google 验证服务，请稍后重试',
  INVALID_ID_TOKEN: '登录凭证无效，请重新登录',
  TOKEN_AUDIENCE_MISMATCH: '登录配置不匹配，请刷新页面后重新登录',
  TOKEN_NOT_YET_VALID: '登录凭证尚未生效，请检查电脑日期和时间',
};
export const languageStorageKey = 'vnhr.ui.locale';
export function resolveLocale(value) { return ['zh-CN', 'vi-VN'].includes(value) ? value : appConfig.locale; }
let locale = appConfig.locale;
try { locale = resolveLocale(globalThis.localStorage?.getItem(languageStorageKey)); } catch { /* Storage is optional for UI preferences. */ }
export const getLocale = () => locale;
export function setLocale(value) {
  const next = resolveLocale(value);
  if (next === locale) return;
  locale = next;
  try { globalThis.localStorage?.setItem(languageStorageKey, locale); } catch { /* Switching still works in memory. */ }
  globalThis.window?.dispatchEvent(new CustomEvent('language-changed', { detail: { locale } }));
}
function interpolate(message, values) {
  return message.replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(values, key) ? String(values[key]) : match);
}
export function t(message, values = {}) {
  const text = String(message ?? '');
  return interpolate(locale === 'vi-VN' && Object.hasOwn(vi, text) ? vi[text] : text, values);
}
// Legacy export retains the Chinese vocabulary; domain keys never depend on UI language.
export const zh = {
  pages: { projects: '专案', dashboard: '工作总览', dl: 'DL 招募', idl: 'IDL 招募', training: '培训管理', relations: '员工关系', visas: '中干签证管理', 'work-items': '工作事项', modules: '职能模块', analytics: '工作分析' },
  categories: { recruitment: '招募管理', training: '培训管理', relations: '员工关系', operations: '人事运营' },
  statuses: { todo: '未开始', inprogress: '进行中', done: '已完成', overdue: '已逾期' },
  priorities: { high: '高', medium: '中', low: '低' },
  metrics: { budget: '编制', active: '在职', demand: '招聘需求', newHires: '每日新招聘人数', hired: '已招聘', pending: '待招聘', achievement: '达成率' },
  sync: { idle: '尚未同步', loading: '正在同步', success: '同步成功', error: '同步失败', stale: '数据可能已过期', auth: '请先登录' },
  errors: { ...authenticationErrors, SIGN_IN_REQUIRED: '请登录后查看数据', SESSION_EXPIRED: '登录已过期，请重新登录', ACCESS_DENIED: '此账号未获访问授权', ACCESS_NOT_CONFIGURED: '访问权限尚未配置', SHEETS_NOT_CONFIGURED: 'Google Sheets 尚未配置', SOURCE_READ_FAILED: '无法读取数据，请检查连接与列映射', LIVE_MODE_DISABLED: '服务器尚未启用真实数据', TIMEOUT: '请求超时，请稍后重试', NETWORK: '网络连接失败，请稍后重试', INVALID_RESPONSE: '服务器返回的数据格式无效' },
};
export const labels = new Proxy(zh, {
  get(target, key) {
    const dictionary = target[key];
    return dictionary && typeof dictionary === 'object'
      ? Object.fromEntries(Object.entries(dictionary).map(([name, text]) => [name, t(text)]))
      : dictionary;
  },
});

const patterns = Object.keys(vi).filter(key => /\{\w+\}/.test(key)).map(key => {
  const names = [...key.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
  const expression = key.split(/\{\w+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
  return { key, names, regex: new RegExp(`^${expression}$`, 'u') };
});
export function translateText(value) {
  const text = String(value ?? '');
  if (locale !== 'vi-VN') return text;
  const trimmed = text.trim();
  let translated = t(trimmed);
  if (translated === trimmed && trimmed.endsWith('：')) translated = `${t(trimmed.slice(0, -1))}: `;
  if (translated === trimmed) {
    for (const { key, names, regex } of patterns) {
      const match = regex.exec(trimmed);
      if (!match) continue;
      translated = t(key, Object.fromEntries(names.map((name, index) => [name, match[index + 1]])));
      break;
    }
  }
  return text.slice(0, text.indexOf(trimmed)) + translated + text.slice(text.indexOf(trimmed) + trimmed.length);
}

// Localize known UI messages only. Mark user/source text to keep it verbatim.
// Original text is retained per node, allowing reversible switching without rebuilding forms.
const sourceText = new WeakMap();
const sourceAttributes = new WeakMap();
export function localize(root = document) {
  const doc = root.ownerDocument || root;
  const walker = doc.createTreeWalker(root, 4); // NodeFilter.SHOW_TEXT
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement?.closest('script, style, noscript, [data-user-content], [data-source-content], [data-no-translate]')) continue;
    if (!sourceText.has(node)) sourceText.set(node, node.nodeValue);
    node.nodeValue = translateText(sourceText.get(node));
  }
  const elements = [...root.querySelectorAll('[aria-label], [title], [placeholder]')];
  if (root.nodeType === 1) elements.unshift(root);
  for (const element of elements) {
    if (element.closest('[data-user-content], [data-source-content], [data-no-translate]')) continue;
    let originals = sourceAttributes.get(element);
    if (!originals) { originals = {}; sourceAttributes.set(element, originals); }
    for (const attribute of ['aria-label', 'title', 'placeholder']) {
      if (!element.hasAttribute(attribute)) continue;
      const current = element.getAttribute(attribute);
      if (!Object.hasOwn(originals, attribute) || current !== originals[attribute].last) originals[attribute] = { source: current, last: current };
      const translated = translateText(originals[attribute].source);
      element.setAttribute(attribute, translated);
      originals[attribute].last = translated;
    }
  }
}
