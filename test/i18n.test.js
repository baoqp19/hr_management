import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { getLocale, setLocale, resolveLocale, labels, zh, t, translateText, localize, languageStorageKey } from '../js/i18n.js';
import { loadTasks, getTasks, configureTasks } from '../js/task-store.js';
import { taskConnectionStrip } from '../js/task-connection.js';
import { number, dateLabel } from '../js/utils.js';
import { renderDashboard } from '../js/dashboard.js';
import { renderTasks } from '../js/tasks.js';
import { renderDL } from '../js/dl-recruitment.js';
import { renderIDL } from '../js/idl-recruitment.js';
import { renderBasicModule, renderModules } from '../js/modules.js';
import { renderAnalytics } from '../js/analytics.js';
import { configureAuth, loginWall, settingsContent } from '../js/auth.js';
import { mockRecruitment } from '../data/mock-data.js';
import { barSet } from '../js/charts.js';

const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
globalThis.window = new EventTarget();
loadTasks();
const sync = { mode: 'demo', interval: 60000, get: module => ({ status: 'success', data: mockRecruitment(module) }) };
function documentFor(html) { return parseHTML(`<!doctype html><html><body>${html}</body></html>`).document; }

test('switches and persists supported locales; domain keys and values remain stable', async () => {
  setLocale('vi-VN');
  assert.equal(storage.get(languageStorageKey), 'vi-VN');
  assert.equal(labels.pages.visas, 'Quản lý visa cán bộ');
  assert.equal(zh.pages.visas, '干部签证管理');
  assert.deepEqual(Object.keys(labels.categories), Object.keys(zh.categories));
  assert.equal((await import('../js/i18n.js?rehydrated')).getLocale(), 'vi-VN');
  assert.equal(number(1234.5), '1.234,5');
  assert.equal(dateLabel('2026-12-02'), '02/12/2026');
  assert.equal(t('查看 {count} 项逾期任务', { count: 2 }), 'Xem 2 nhiệm vụ quá hạn');
  assert.equal(translateText('显示 5 项 / 共 12 项任务'), 'Hiển thị 5 / 12 nhiệm vụ');
  assert.equal(resolveLocale('invalid'), 'zh-CN');
  setLocale('zh-CN');
  assert.equal(labels.pages.visas, '干部签证管理');
  assert.equal(number(1234.5), '1,234.5');
});

test('localizes and restores static text, placeholders and ARIA without altering form data', () => {
  const doc = documentFor('<h1>工作任务</h1><label>工作事项 <span>*</span></label><input value="工作总览" placeholder="输入责任人" aria-label="责任人"><select><option value="training">培训管理</option></select><p data-user-content>工作总览</p><p data-source-content>进行中</p>');
  setLocale('vi-VN'); localize(doc);
  assert.equal(doc.querySelector('h1').textContent, 'Quản lý nhiệm vụ');
  assert.equal(doc.querySelector('input').value, '工作总览');
  assert.equal(doc.querySelector('input').getAttribute('placeholder'), 'Nhập người phụ trách');
  assert.equal(doc.querySelector('input').getAttribute('aria-label'), 'Người phụ trách');
  assert.equal(doc.querySelector('option').value, 'training');
  assert.equal(doc.querySelector('[data-user-content]').textContent, '工作总览');
  assert.equal(doc.querySelector('[data-source-content]').textContent, '进行中');
  setLocale('zh-CN'); localize(doc);
  assert.equal(doc.querySelector('h1').textContent, '工作任务');
  assert.equal(doc.querySelector('input').getAttribute('placeholder'), '输入责任人');
  assert.equal(doc.querySelector('input').getAttribute('aria-label'), '责任人');
  setLocale('vi-VN'); localize(doc);
  assert.equal(doc.querySelector('input').getAttribute('placeholder'), 'Nhập người phụ trách');
  doc.querySelector('input').setAttribute('aria-label', '查看 3 项逾期任务');
  localize(doc);
  assert.equal(doc.querySelector('input').getAttribute('aria-label'), 'Xem 3 nhiệm vụ quá hạn');
});

test('Vietnamese covers each page and dialogs while source/user content stays untouched', async () => {
  setLocale('vi-VN');
  const before = JSON.stringify(getTasks());
  configureAuth({ mode: 'demo' });
  const failedSync = { mode: 'live', interval: 60000, get: () => ({ status: 'error', error: 'SOURCE_READ_FAILED', data: null }) };
  const staleSync = { mode: 'live', interval: 60000, get: module => ({ status: 'stale', error: 'NETWORK', data: { ...mockRecruitment(module), warnings: ['UNMAPPED_date'] } }) };
  const views = {
    dashboard: renderDashboard(sync), tasks: renderTasks(), dl: renderDL(sync), idl: renderIDL(sync),
    training: renderBasicModule('training'), relations: renderBasicModule('relations'), modules: renderModules(), analytics: renderAnalytics(),
    settings: settingsContent(sync), login: loginWall(), shell: await readFile(new URL('../index.html', import.meta.url), 'utf8'),
    failedDL: renderDL(failedSync), staleIDL: renderIDL(staleSync),
  };
  const untranslated = {};
  for (const [name, html] of Object.entries(views)) {
    const doc = name === 'shell' ? parseHTML(html).document : documentFor(html);
    localize(doc);
    const walker = doc.createTreeWalker(doc, 4);
    const missing = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('script, style, noscript, title, .brand, .app-footer, [data-user-content], [data-source-content], [data-no-translate]')) continue;
      if (/\p{Script=Han}/u.test(node.nodeValue)) missing.push(node.nodeValue.trim());
    }
    if (missing.length) untranslated[name] = missing;
  }
  assert.deepEqual(untranslated, {});
  assert.equal(JSON.stringify(getTasks()), before);
  assert.equal(barSet('编制', [20]).label, 'Biên chế');
  setLocale('zh-CN');
});

test('language changes still work when browser storage is unavailable', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { setItem() { throw new Error('disabled'); } };
  assert.doesNotThrow(() => setLocale('vi-VN'));
  assert.equal(getLocale(), 'vi-VN');
  globalThis.localStorage = previous;
  setLocale('zh-CN');
});

test('shared task setup, login and legacy import messages are translated', () => {
  setLocale('vi-VN');
  configureTasks({ mode: 'live', tasksConfigured: false });
  configureAuth({ mode: 'live', accessConfigured: true });
  const doc = documentFor(taskConnectionStrip() + settingsContent(sync) + loginWall('tasks'));
  localize(doc);
  assert.equal(/\p{Script=Han}/u.test(doc.body.textContent), false);
  assert.match(doc.body.textContent, /Firebase/);
  assert.match(doc.body.textContent, /Nhập mật khẩu để quản lý nhiệm vụ nhóm/);
  configureTasks({ mode: 'demo' });
  setLocale('zh-CN');
});
