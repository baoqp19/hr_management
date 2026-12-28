import {bindEvents} from './relations-events.js';
import { appConfig } from '../config/app.config.js';
import {renderProjects, bindProjects} from './projects.js';
import { getRuntimeConfig } from './api.js';
import { SyncController } from './sync.js';
import { configureTasks, startTaskSync, stopTaskSync, getTasks, getStorageError, taskWriteError, importLegacyTasks, legacyTasks } from './task-store.js';
import { taskConnectionStrip } from './task-connection.js';
import { initNavigation, getPage } from './navigation.js';
import { bindTalent, renderTalent } from './talent.js';
import { renderDashboard, bindDashboard, updateReportCapture } from './dashboard.js';
import { mountPageMotion, stopPageMotion } from './page-motion.js';
import { configureStaffing, clearStaffing, bindStaffing, closeStaffingEditor } from './staffing-ui.js';
import {relationsSummaryStore} from './relations-summary-store.js';
import {bindRelationsSummary,resetRelationsSummary} from './relations-summary.js';
import { resetStaffingMotion } from './staffing-motion.js';
import { initTaskActions, openTask, exportTasks } from './tasks.js';
import { renderDL, mountDLCharts } from './dl-recruitment.js';
import { clearJobLibrary } from './idl-jobs.js';
import { renderIDL, mountIDLCharts, bindIDLRecruitment, closeIDLPositions } from './idl-recruitment.js';
import { renderBasicModule, renderModules, configureBasicModules, clearBasicModules, bindBasicModule, closeBasicModuleEditor } from './modules.js';
import { moduleStore } from './module-store.js';
import { seedInstructorStore } from './seed-instructors-store.js';
import { trainingPlanStore } from './training-plan-store.js';
import { visaStore } from './visa-store.js';
import { renderVisas, bindVisas, enterVisas, resetVisas, closeVisaEditor } from './visas.js';
import { renderWorkItems, bindWorkItems, resetWorkItems } from './work-items.js';
import { turnoverImportStore } from './turnover-import-store.js';
import { bindIDLTurnover, resetIDLTurnover } from './idl-turnover.js';
import { closeTurnoverDialogs } from './turnover-import-ui.js';
import { renderAnalytics, mountAnalyticsCharts } from './analytics.js';
import { destroyCharts } from './charts.js';
import { bindRecruitmentFilters, syncLabel } from './recruitment-ui.js';
import { configureAuth, isSignedIn, isSigningIn, loginWall, renderPinForm, settingsContent, signOut, refreshAuthUI, restoreSession } from './auth.js';
import { toast, icon } from './utils.js';
import { getLocale, setLocale, localize, labels, languageStorageKey, t } from './i18n.js';
let runtime;
let sync;
let pageEnteredAt;
function render({ enter = false } = {}) {
  if (!sync) return;
  stopPageMotion();
  destroyCharts();
  const page = getPage();
  const talent = page === 'idl' && location.hash === '#idl/talent';
  if (page !== 'idl' || (runtime.mode === 'live' && !isSignedIn())) closeIDLPositions();
  updateReportCapture(page === 'dashboard');
  closeBasicModuleEditor(page);
  closeVisaEditor(page);
  if (page !== 'idl' || talent) { closeStaffingEditor(); resetStaffingMotion(); closeTurnoverDialogs(); }
  const view = document.querySelector('#app-view');
  view.classList.toggle('dashboard-view', page === 'dashboard');
  view.classList.toggle('recruitment-view', ['dl', 'idl'].includes(page));
  view.classList.toggle('motion-view', ['dashboard', 'dl', 'idl', 'training', 'relations'].includes(page));
  if (enter) pageEnteredAt = performance.now();
  if (['dl', 'idl', 'training', 'relations', 'visas', 'work-items', 'projects'].includes(page) && runtime.mode === 'live' && !isSignedIn()) {
    view.innerHTML = loginWall(page === 'visas' ? 'visas' : ['training', 'relations'].includes(page) ? 'modules' : 'recruitment'); localize(view); renderPinForm('pin-login'); return;
  }
  if (talent) {
    closeIDLPositions();
    if (!view.querySelector('[data-talent]') || enter) {
      view.innerHTML = renderTalent(runtime.mode);
      localize(view);
      bindTalent(view, runtime.mode);
    }
    return;
  }
  if (page === 'visas' && enter) enterVisas();
  const renders = { dashboard: () => renderDashboard(sync), dl: () => renderDL(sync), idl: () => renderIDL(sync), training: () => renderBasicModule('training'), relations: () => renderBasicModule('relations'), visas: renderVisas, modules: renderModules, analytics: renderAnalytics };
  renders['work-items'] = () => renderWorkItems(runtime.mode === 'live',enter);
  renders.projects = renderProjects;
  view.innerHTML = renders[page]();
  if (page === 'dashboard') {
    bindDashboard(render, sync);
  }
  if (page === 'visas') bindVisas();
  if (page === 'work-items') bindWorkItems();
  if (page === 'projects') bindProjects(render);
  if (['training', 'relations'].includes(page)) bindBasicModule(page);
  if (page==='relations') {bindEvents(render);bindRelationsSummary(render);}
  if (page === 'dl') { mountDLCharts(sync, { enteredAt: pageEnteredAt }); bindRecruitmentFilters('dl', render); }
  if (page === 'idl') { mountIDLCharts(sync, { enteredAt: pageEnteredAt }); bindRecruitmentFilters('idl', render); bindIDLRecruitment(sync); bindStaffing(); bindIDLTurnover(); }
  if (page === 'analytics') mountAnalyticsCharts();
  if (['dashboard', 'dl', 'idl', 'training', 'relations'].includes(page)) mountPageMotion(pageEnteredAt);
  localize(view);
  updateTaskControls();
}
function updateTaskControls() {
  const blocked = Boolean(taskWriteError());
  document.querySelectorAll('[data-action="new-task"], [data-edit-task], [data-complete-task], [data-delete-task]').forEach(button => { button.disabled = blocked; });
}
function renderSettings(showLogin = true) {
  document.querySelector('#settings-title').textContent = t(runtime.mode === 'demo' ? '示例工作区' : isSignedIn() ? '账户与访问' : '登录');
  document.querySelector('#settings-content').innerHTML = settingsContent();
  document.querySelector('#sign-out')?.addEventListener('click', () => signOut());
  localize(document.querySelector('#settings-content'));
  if (showLogin) {
    renderPinForm('pin-settings-login');
    if (document.querySelector('#settings-modal').classList.contains('show')) document.querySelector('#pin-settings-login input:not(:disabled)')?.focus();
  }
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
    const dateIcon=document.querySelector('.header-date-icon');
    if(dateIcon)dateIcon.title=document.querySelector('#header-date').textContent;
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
  initTaskActions();
  document.querySelector('#settings-modal').addEventListener('shown.bs.modal', () => document.querySelector('#pin-settings-login input:not(:disabled)')?.focus());
  try { runtime = await getRuntimeConfig(); }
  catch { runtime = { mode: 'unavailable', accessConfigured: false }; }
  configureTasks(runtime);
  configureStaffing(runtime);
  configureBasicModules(runtime);
  visaStore.configure(runtime); resetVisas();
  turnoverImportStore.configure(runtime);resetIDLTurnover();
  relationsSummaryStore.configure(runtime);resetRelationsSummary();
  sync = new SyncController({ mode: runtime.mode });
  if (runtime.mode === 'unavailable') for (const module of ['dl', 'idl']) { sync.entries[module].status = 'error'; sync.entries[module].error = 'NETWORK'; }
  configureAuth(runtime, () => { render(); localize(document); sync.start(); startTaskSync(); moduleStore.load({refresh:true}); seedInstructorStore.load({refresh:true}); relationsSummaryStore.start(); turnoverImportStore.load({refresh:true}); }, () => {
    clearJobLibrary(sync);
    stopTaskSync(); clearStaffing(); clearBasicModules(); resetVisas();visaStore.clear(); resetIDLTurnover();turnoverImportStore.clear(); sync.clear(); relationsSummaryStore.clear();resetRelationsSummary();
    for (const id of ['task-modal', 'confirm-modal']) window.bootstrap.Modal.getInstance(document.getElementById(id))?.hide();
    resetWorkItems();
    document.querySelector('#task-form').reset();
    render(); localize(document);
  });
  moduleStore.addEventListener('change', () => {
    if (['SIGN_IN_REQUIRED', 'INVALID_SESSION'].includes(moduleStore.error) && isSignedIn()) { signOut(moduleStore.error); return; }
    if (['dashboard', 'training', 'relations'].includes(getPage())) render();
  });
  relationsSummaryStore.addEventListener('change',()=>{if(['dashboard','relations'].includes(getPage()))render();});
  relationsSummaryStore.addEventListener('auth-expired',()=>{if(isSignedIn())signOut('SESSION_EXPIRED');});
  seedInstructorStore.addEventListener('change',()=>{if(getPage()==='dashboard')render();});
  seedInstructorStore.addEventListener('auth-expired',()=>{if(isSignedIn())signOut('SESSION_EXPIRED');});
  trainingPlanStore.addEventListener('auth-expired',()=>{if(isSignedIn())signOut('SESSION_EXPIRED');});
  visaStore.addEventListener('auth-expired',()=>{if(isSignedIn())signOut('SESSION_EXPIRED');});
  turnoverImportStore.addEventListener('auth-expired',()=>{if(isSignedIn())signOut('SESSION_EXPIRED');});
  turnoverImportStore.addEventListener('change',()=>{if(getPage()==='dashboard')render();});
  window.addEventListener('auth-changed', () => {
    render();
    renderSettings(document.querySelector('#settings-modal').classList.contains('show'));
    refreshAuthUI();
  });
  document.querySelector('#footer-mode').textContent = runtime.mode === 'demo' ? 'DEMO · 示例数据 / 本地存储' : runtime.mode === 'live' ? 'GOOGLE SHEETS · 只读连接' : '数据连接不可用';
  refreshAuthUI();
  sync.addEventListener('change', event => {
    const { module, status } = event.detail;
    if (getPage() === 'dashboard') { render(); return; }
    if (status === 'loading') {
      document.querySelectorAll(`[data-sync-label="${module}"]`).forEach(element => { element.outerHTML = syncLabel(module, sync); });
      document.querySelectorAll(`[data-refresh="${module}"]`).forEach(button => { button.disabled = true; button.classList.add('spin'); });
    } else if (getPage() === module) render();
  });
  sync.addEventListener('auth-expired', event => {
    signOut(event.detail?.code || 'SESSION_EXPIRED');
  });
  initNavigation(() => render({ enter: true }));
  refreshLanguage();
  if (runtime.mode === 'demo') { sync.start(); moduleStore.load(); seedInstructorStore.load(); relationsSummaryStore.start(); turnoverImportStore.load(); }
  window.addEventListener('tasks-changed', () => render());
  window.addEventListener('tasks-status-changed', () => {
    document.querySelectorAll('[data-task-connection]').forEach(element => { element.outerHTML = taskConnectionStrip(); });
    updateTaskControls();
    if (getPage() === 'dashboard') render();
    localize(document);
  });
  window.addEventListener('tasks-auth-expired', event => signOut(event.detail?.code || 'SESSION_EXPIRED'));
  document.addEventListener('click', async event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'new-task') openTask();
    if (action === 'export-tasks') exportTasks();
    if (action === 'export-all') exportTasks(getTasks());
    if (action === 'export-legacy-tasks') exportTasks(legacyTasks());
    if (action === 'settings') showSettings();
    if (action === 'account') {
      if (isSignedIn() || isSigningIn()) signOut();
      else showSettings();
    }
    if (action === 'import-tasks') {
      const button = event.target.closest('button');
      button.disabled = true;
      try { const count = await importLegacyTasks(); toast(`已导入 ${count} 项任务`); }
      catch (error) { toast(error.message); }
      finally { window.dispatchEvent(new CustomEvent('tasks-status-changed')); }
    }
    const module = event.target.closest('[data-refresh]')?.dataset.refresh;
    if (module && ['demo', 'live'].includes(runtime.mode)) sync.refresh(module);
  });
  window.addEventListener('online', async () => {
    if (runtime.mode !== 'live') return;
    if (!isSignedIn()) { await restoreSession(); return; }
    sync.refreshAll(); stopTaskSync(false); startTaskSync();
  });
  window.addEventListener('pagehide', () => { sync.stop(); stopTaskSync(false); });
  window.addEventListener('pageshow', event => { if (event.persisted && (runtime.mode === 'demo' || isSignedIn())) { sync.start(); startTaskSync(); } });
  if (runtime.mode === 'live') await restoreSession();
  if (getStorageError()) toast(getStorageError());
  if (!window.Chart) toast('图表资源加载失败，请运行 npm install 后刷新页面');
}
start().catch(() => {
  document.querySelector('#app-view').innerHTML = `<div class="empty-state">${icon('exclamation-circle')}工作台未能启动。请先运行 npm install，再使用 npm run dev 或 Live Server 打开。</div>`;
  localize(document.querySelector('#app-view'));
});
