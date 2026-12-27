import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML, Event } from 'linkedom';
import { seedInstructors } from '../data/seed-instructors.js';
import { renderSeedInstructors, bindSeedInstructors } from '../js/seed-instructors.js';
import { renderBasicModule } from '../js/modules.js';
import { getLocale, setLocale, localize } from '../js/i18n.js';

const documentFor = html => parseHTML(`<html><body>${html}</body></html>`).document;

test('Training contains one subsection per original sheet with reconciled source totals', () => {
  const doc = documentFor(renderBasicModule('training'));
  assert.equal(doc.querySelector('.page-heading p, [data-basic-module] > .mode-strip, #seed-panel-bu3 .seed-sheet-heading'), null);
  assert.ok(doc.querySelector('#seed-panel-departments .seed-sheet-heading'));
  assert.equal(doc.querySelector('#seed-instructors-title').textContent, '种子教官');
  assert.deepEqual([...doc.querySelectorAll('[data-seed-tab]')].map(tab => tab.textContent), ['种子教官专案BU3', '部门明细']);
  assert.equal(doc.querySelectorAll('.seed-stat').length, 5);
  assert.deepEqual(seedInstructors.sheets[0].summary.map(([, value]) => value), [219, 3, 216, 12, 22]);
  for (const sheet of seedInstructors.sheets) {
    assert.equal(sheet.rows.length, 7);
    assert.deepEqual(sheet.rows.at(-1).slice(1, 7), [219, 3, 216, 12, 22, 2]);
    for (let column = 1; column <= 6; column++) {
      assert.equal(sheet.rows.slice(0, -1).reduce((sum, row) => sum + row[column], 0), sheet.rows.at(-1)[column]);
    }
  }
  const details = doc.querySelector('#seed-panel-departments');
  assert.equal(details.querySelectorAll('thead th').length, 9);
  assert.equal(details.querySelector('tbody tr .seed-notes').textContent, '—');
  assert.equal(details.querySelector('tbody tr td:nth-child(7)').textContent, '0');
  assert.match(details.textContent, /因家人生病需长期照顾\n已找到符合个人职业发展方向的工作机会/);
  assert.equal(documentFor(renderBasicModule('relations')).querySelector('[data-seed-instructors]'), null);
});

test('sheet tabs switch by click and keyboard and retain selection after a rerender', () => {
  const doc = documentFor(renderSeedInstructors());
  bindSeedInstructors(doc);
  const tabs = [...doc.querySelectorAll('[data-seed-tab]')];
  const panels = [...doc.querySelectorAll('[role="tabpanel"]')];
  tabs[1].click();
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].tabIndex, -1);
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, false);
  const rerendered = documentFor(renderSeedInstructors());
  assert.equal(rerendered.querySelector('#seed-tab-departments').getAttribute('aria-selected'), 'true');
  for (const [index, key, target] of [[1,'ArrowRight',0], [0,'ArrowLeft',1], [1,'Home',0], [0,'End',1]]) {
    const event = new Event('keydown', { bubbles:true, cancelable:true });
    event.key = key;
    tabs[index].dispatchEvent(event);
    assert.equal(tabs[target].getAttribute('aria-selected'), 'true');
    assert.equal(event.defaultPrevented, true);
  }
  tabs[0].click();
});

test('Vietnamese translates controls while preserving worksheet labels and notes', () => {
  const locale = getLocale();
  try {
    setLocale('vi-VN');
    const doc = documentFor(renderSeedInstructors());
    localize(doc);
    assert.equal(doc.querySelector('#seed-tab-departments').textContent, '部门明细');
    assert.equal(doc.querySelector('#seed-panel-departments thead th').textContent, '部门');
    assert.match(doc.querySelector('#seed-panel-departments').textContent, /因家人生病需长期照顾/);
  } finally { setLocale(locale); }
});
