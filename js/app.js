import { appConfig } from '../config/app.config.js';
import { getRuntimeConfig } from './api.js';
import { SyncController } from './sync.js';
import { loadTasks, getTasks, taskStats, getStorageError } from './task-store.js';
import { initNavigation, getPage, navigate } from './navigation.js';
import { renderDashboard, mountDashboardCharts } from './dashboard.js';
import { renderTasks, bindTaskFilters, initTaskActions, openTask, exportTasks, setTaskFilters } from './tasks.js';
import { renderDL, mountDLCharts } from './dl-recruitment.js';
import { renderIDL, mountIDLCharts } from './idl-recruitment.js';
import { renderBasicModule, renderModules } from './modules.js';
import { renderAnalytics, mountAnalyticsCharts } from './analytics.js';
import { destroyCharts } from './charts.js';
import { bindRecruitmentFilters, syncLabel } from './recruitment-ui.js';
import { configureAuth, isSignedIn, isSigningIn, loginWall, renderGoogleButton, settingsContent, signOut, refreshAuthUI } from './auth.js';
import { toast, icon } from './utils.js';
import { getLocale, setLocale, localize, labels, languageStorageKey } from './i18n.js';
let runtime;
let sync;
function updateTaskCounts() {
  const stats = taskStats();
  document.querySelector('#nav-task-count').textContent = stats.total;
  document.querySelector('#notification-dot').hidden = stats.overdue === 0;
  document.querySelector('#due-notification').setAttribute('aria-label', `查看 ${stats.overdue} 项逾期任务`);
}
function render() {
  if (!sync) return;
  destroyCharts();
  const page = getPage();
  const view = document.querySelector('#app-view');
  if (['dl', 'idl'].includes(page) && runtime.mode === 'live' && !isSignedIn()) {
    view.innerHTML = loginWall(); localize(view); renderGoogleButton('google-login'); return;
  }
  const renders = { dashboard: () => renderDashboard(sync), tasks: renderTasks, dl: () => renderDL(sync), idl: () => renderIDL(sync), training: () => renderBasicModule('training'), relations: () => renderBasicModule('relations'), modules: renderModules, analytics: renderAnalytics };
  view.innerHTML = renders[page]();
  if (page === 'dashboard') mountDashboardCharts();
  if (page === 'tasks') bindTaskFilters();
  if (page === 'dl') { mountDLCharts(sync); bindRecruitmentFilters('dl', render); }
  if (page === 'idl') { mountIDLCharts(sync); bindRecruitmentFilters('idl', render); }
  if (page === 'analytics') mountAnalyticsCharts();
  localize(view);
}
function renderSettings(showLogin = true) {
  document.querySelector('#settings-content').innerHTML = settingsContent(sync);
  document.querySelector('#sign-out')?.addEventListener('click', () => signOut());
  localize(document.querySelector('#settings-content'));
  if (showLogin) renderGoogleButton('google-settings-login');
}
function showSettings() {
  renderSettings();
  window.bootstrap.Modal.getOrCreateInstance(document.querySelector('#settings-modal')).show();
}
async function start() {
  const refreshLanguage = () => {
    document.documentElement.lang = getLocale();
    document.querySelector('#language-select').value = getLocale();
    document.querySelector('#header-date').textContent = new Intl.DateTimeFormat(getLocale(), { timeZone: appConfig.timeZone, year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
    document.querySelector('#breadcrumb-title').textContent = labels.pages[getPage()];
    document.title = `${labels.pages[getPage()]} · VN-HR工作台`;
    localize(document);
    if (runtime) refreshAuthUI();
  };
  refreshLanguage();
  document.querySelector('#language-select').addEventListener('change', event => setLocale(event.target.value));
  window.addEventListener('language-changed', () => {
    render();
    if (document.querySelector('#settings-modal').classList.contains('show')) showSettings();
    refreshLanguage();
  });
  window.addEventListener('storage', event => { if (event.key === languageStorageKey) setLocale(event.newValue); });
  loadTasks(); updateTaskCounts(); initTaskActions();
  try { runtime = await getRuntimeConfig(); }
  catch { runtime = { mode: 'unavailable', accessConfigured: false }; }
  sync = new SyncController({ mode: runtime.mode });
  if (runtime.mode === 'unavailable') for (const module of ['dl', 'idl']) { sync.entries[module].status = 'error'; sync.entries[module].error = 'NETWORK'; }
  configureAuth(runtime, () => { render(); localize(document); sync.start(); }, () => { sync.clear(); render(); localize(document); });
  window.addEventListener('auth-changed', () => {
    render();
    renderSettings(document.querySelector('#settings-modal').classList.contains('show'));
    refreshAuthUI();
  });
  document.querySelector('#footer-mode').textContent = runtime.mode === 'demo' ? 'DEMO · 示例数据 / 本地存储' : runtime.mode === 'live' ? 'GOOGLE SHEETS · 只读连接' : '数据连接不可用';
  refreshAuthUI();
  sync.addEventListener('change', event => {
    const { module, status } = event.detail;
    if (status === 'loading') {
      document.querySelectorAll(`[data-sync-label="${module}"]`).forEach(element => { element.outerHTML = syncLabel(module, sync); });
      document.querySelectorAll(`[data-refresh="${module}"]`).forEach(button => { button.disabled = true; button.classList.add('spin'); });
    } else if (getPage() === 'dashboard' || getPage() === module) render();
  });
  sync.addEventListener('auth-expired', event => {
    signOut(event.detail?.code || 'SESSION_EXPIRED');
  });
  initNavigation(render);
  refreshLanguage();
  if (runtime.mode === 'demo') sync.start();
  window.addEventListener('tasks-changed', () => { updateTaskCounts(); render(); localize(document.querySelector('#due-notification')); });
  document.querySelector('#due-notification').addEventListener('click', () => { setTaskFilters({ status: 'overdue' }); navigate('tasks'); });
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'new-task') openTask();
    if (action === 'export-tasks') exportTasks();
    if (action === 'export-all') exportTasks(getTasks());
    if (action === 'settings') showSettings();
    if (action === 'account') {
      if (isSignedIn() || isSigningIn()) signOut();
      else showSettings();
    }
    const module = event.target.closest('[data-refresh]')?.dataset.refresh;
    if (module && ['demo', 'live'].includes(runtime.mode)) sync.refresh(module);
  });
  window.addEventListener('online', () => { if (runtime.mode === 'live' && isSignedIn()) sync.refreshAll(); });
  window.addEventListener('pagehide', () => sync.stop());
  window.addEventListener('pageshow', event => { if (event.persisted && (runtime.mode === 'demo' || isSignedIn())) sync.start(); });
  if (getStorageError()) toast(getStorageError());
  if (!window.Chart) toast('图表资源加载失败，请运行 npm install 后刷新页面');
}
start().catch(() => {
  document.querySelector('#app-view').innerHTML = `<div class="empty-state">${icon('exclamation-circle')}工作台未能启动。请先运行 npm install，再使用 npm run dev 或 Live Server 打开。</div>`;
  localize(document.querySelector('#app-view'));
});
