import { seedInstructors } from '../data/seed-instructors.js';
import { escapeHtml as e, icon, number } from './utils.js';
import { t } from './i18n.js';

let selectedSheet = seedInstructors.sheets[0].id;

function sheetTable(sheet) {
  const rowHtml = row => `<tr>${row.map((value, index) => {
    const tag = index === 0 ? 'th' : 'td';
    return `<${tag}${index === 0 ? ' scope="row"' : ''}${typeof value === 'number' ? ' class="seed-number"' : ''}>${value == null ? '—' : typeof value === 'number' ? number(value) : e(value)}</${tag}>`;
  }).join('')}</tr>`;
  return `<div class="table-responsive seed-table-scroll"><table class="table seed-table" data-source-content>
    <caption class="visually-hidden">${e(sheet.name)} — ${e(sheet.tableTitle || sheet.title)}</caption>
    <thead><tr>${sheet.columns.map(label => `<th scope="col">${e(label)}</th>`).join('')}</tr></thead>
    <tbody>${sheet.rows.slice(0, -1).map(row => rowHtml(row)).join('')}</tbody>
    <tfoot>${rowHtml(sheet.rows.at(-1))}</tfoot>
  </table></div>`;
}

export function renderSeedInstructors() {
  return `<section class="panel seed-instructors" aria-labelledby="seed-instructors-title" data-seed-instructors>
    <div class="panel-head"><div class="seed-heading"><span class="kpi-icon purple">${icon('mortarboard')}</span><div>
      <h2 id="seed-instructors-title" data-source-content>种子教官</h2><p>${t('按工作表查看项目进度与部门明细。')}</p>
    </div></div><span class="tag purple">BU3</span></div>
    <div class="seed-tabs" role="tablist" aria-label="${e(t('种子教官工作表'))}">${seedInstructors.sheets.map(sheet => `<button type="button" role="tab" id="seed-tab-${sheet.id}" aria-controls="seed-panel-${sheet.id}" aria-selected="${sheet.id === selectedSheet}" tabindex="${sheet.id === selectedSheet ? 0 : -1}" data-seed-tab="${sheet.id}" data-source-content>${e(sheet.name)}</button>`).join('')}</div>
    ${seedInstructors.sheets.map(sheet => `<div role="tabpanel" id="seed-panel-${sheet.id}" aria-labelledby="seed-tab-${sheet.id}" tabindex="0" ${sheet.id === selectedSheet ? '' : 'hidden'}>
      <div class="seed-sheet-heading"><h3 data-source-content>${e(sheet.title)}</h3>${sheet.summaryTitle ? `<p data-source-content>${e(sheet.summaryTitle)}</p>` : ''}</div>
      ${sheet.summary ? `<div class="seed-summary">${sheet.summary.map(([label, value]) => `<article class="seed-stat"><span data-source-content>${e(label)}</span><strong>${number(value)}<small>${t('人')}</small></strong></article>`).join('')}</div><h4 class="seed-table-title" data-source-content>${e(sheet.tableTitle)}</h4>` : ''}
      ${sheetTable(sheet)}
    </div>`).join('')}
    <p class="seed-source">${t('Excel 导入快照，不随刷新自动更新。')} <span data-source-content>${e(seedInstructors.source)}</span></p>
  </section>`;
}

export function bindSeedInstructors(root) {
  const section = root.querySelector('[data-seed-instructors]');
  if (!section) return;
  const tabs = [...section.querySelectorAll('[data-seed-tab]')];
  const select = tab => {
    selectedSheet = tab.dataset.seedTab;
    for (const item of tabs) {
      const active = item === tab;
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      section.querySelector(`#${item.getAttribute('aria-controls')}`).hidden = !active;
    }
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', event => {
      const next = { ArrowRight:(index + 1) % tabs.length, ArrowLeft:(index - 1 + tabs.length) % tabs.length, Home:0, End:tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[next]);
      tabs[next].focus();
    });
  });
}
