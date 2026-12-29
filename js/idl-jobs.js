import { fetchIDLJobs } from './api.js';
import { escapeHtml as e } from './utils.js';
import { t } from './i18n.js';

export const jobLibraryTitle = 'IDL岗位职责库';
const states = new WeakMap();
export const clearJobLibrary = sync => states.delete(sync);
const examples = [
  { group: 'BU', title: '品质工程师', duties: '分析产品质量问题', requirements: '熟悉质量管理工具' },
  { group: '周边', title: '人事专员', duties: '安排面试及入职手续', requirements: '具备良好的沟通能力' },
];

export function renderJobLibrary() {
  return `<section class="panel jd-library" aria-labelledby="jd-title">
    <header><i class="bi bi-folder-fill" aria-hidden="true"></i>
      <div><h2 id="jd-title" data-no-translate>${jobLibraryTitle}</h2><small>${t('岗位JD资料库，供团队成员参考使用')}</small></div>
      <form role="search" class="input-group">
        <input class="form-control" type="search" aria-label="${t('岗位名称')}" placeholder="${t('请输入岗位名称关键词')}">
        <button class="btn btn-primary">${t('搜索')}</button>
      </form>
    </header>
    <div class="jd-filter"><label for="jd-group">${t('部门')}</label>
      <select class="form-select" id="jd-group">
        <option value="">${t('全部')}</option><option value="BU">BU</option><option value="周边">${t('周边')}</option>
      </select><output></output>
    </div>
    <div class="jd-scroll" tabindex="0" role="region" aria-labelledby="jd-title">
      <table><thead><tr>${['部门','岗位名称','工作职责（主要内容）','任职要求'].map(key => `<th scope="col">${t(key)}</th>`).join('')}</tr></thead>
      <tbody></tbody></table>
    </div>
  </section>`;
}

export async function bindJobLibrary(root, sync) {
  const panel = root.querySelector('.jd-library');
  if (!panel) return;
  const state = states.get(sync) || { group: '', query: '' };
  states.set(sync, state);
  const input = panel.querySelector('input');
  const select = panel.querySelector('select');
  const output = panel.querySelector('output');
  const body = panel.querySelector('tbody');
  input.value = state.query;
  select.querySelector(`option[value="${state.group}"]`).selected = true;
  const demo = sync.mode === 'demo';
  function update() {
    state.group = select.value || '';
    state.query = input.value;
    if (!state.jobs) return;
    const keyword = input.value.trim().toLowerCase();
    const matches = state.jobs.filter(job => (!state.group || job.group === state.group) && job.title.toLowerCase().includes(keyword));
    output.textContent = `${demo ? t('JD示例') + ' · ' : ''}${matches.length} / ${state.jobs.length}`;
    body.innerHTML = matches.map(job => `<tr>
      <td><span class="${job.group === 'BU' ? 'jd-bu' : 'jd-support'}">${t(job.group)}</span></td>
      <th scope="row" data-source-content>${e(job.title)}</th>
      <td data-source-content>${e(job.duties)}</td><td data-source-content>${e(job.requirements)}</td>
    </tr>`).join('') || `<tr><td colspan="4">${t('未找到匹配的岗位')}</td></tr>`;
    panel.querySelector('.jd-scroll').scrollTop = 0;
  }
  input.addEventListener('input', update);
  select.addEventListener('change', update);
  panel.querySelector('form').addEventListener('submit', event => { event.preventDefault(); update(); });
  async function load() {
    output.textContent = t('正在加载岗位…');
    try {
      state.jobs ??= demo ? examples : (await fetchIDLJobs()).jobs;
      update();
    } catch {
      output.innerHTML = `<button class="btn btn-link" type="button">${t('加载失败，点击重试')}</button>`;
      output.querySelector('button').addEventListener('click', load);
    }
  }
  await load();
}
