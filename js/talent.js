import { escapeHtml as e, icon } from './utils.js';
import { t, localize } from './i18n.js';
import { readTalent, saveTalent } from './api.js';
import { extractCV, readCV } from './cv.js';

import { columns, choices, padRow } from './talent-stats.js';
import { talentDashboard } from './talent-dashboard.js';
import { readTalentExcel, exportTalentExcel } from './talent-excel.js';

const options=i=>choices[i].map(value=>`<option value="${value}">${value}</option>`).join('');
const localKey = 'vnhr.demo.talent.v1';

export function renderTalent(mode) {
  // Keep original labels so switching languages preserves an open CV draft.
  return `<section data-talent class="panel">
    <header><div><a href="#idl">${icon('arrow-left')} IDL 招募</a>
      <h1>人才看板 <span class="badge" data-no-translate></span></h1></div>
      <button type="button" data-import class="btn btn-light" disabled>${icon('file-earmark-arrow-up')} 导入 Excel</button>
      <input type="file" data-excel hidden accept=".xlsx">
      <button type="button" data-export class="btn btn-light" disabled>${icon('download')} 导出当前筛选</button>
    </header>
    <div class="talent-filters">
      <input type="search" class="form-control" placeholder="搜索候选人" aria-label="搜索候选人">
      <select class="form-select" data-progress aria-label="当前进度"><option value="">全部进度</option>${options(9)}<option value="blank">未填写</option></select>
      <button type="button" data-upload class="btn btn-light" disabled>${icon('file-earmark-person')} 导入简历</button>
      <button type="button" data-new class="btn btn-primary" disabled>${icon('plus-lg')} 新增候选人</button>
      <button type="button" data-jump class="btn btn-light">${icon('list-ul')} 候选人列表</button>
    </div>
    <div data-dashboard></div>
    <h2 data-list>人才库</h2>
    <button class="cv-drop" disabled type="button">${icon('file-earmark-arrow-up')} 点击或拖入简历
      <small>PDF · DOCX · TXT · ≤ 10 MB</small></button>
    <input type="file" data-cv hidden accept=".pdf,.docx,.txt">
    <small>${mode==='demo'?'示例模式：仅保存在此浏览器。':'仅保存确认后的信息，不上传简历原件。'}</small>
    <p role="status"></p>
    <form hidden>
      <p data-name-note hidden>请核对姓名的汉越读音。原名：<strong data-no-translate></strong></p>
      <p data-duration-note hidden>工作年限按简历中注明的起止月份估算。</p>
      <details hidden><summary>核对简历原文</summary><pre data-no-translate></pre></details>
      <fieldset>
      ${columns.map((name,i)=>`<label>${name}${choices[i]?`<select class="form-select"><option value="">未填写</option>${options(i)}</select>`:[4,5,7,8].includes(i)?`<textarea rows="3" maxlength="${i===7?3000:i===8?1500:300}" class="form-control"></textarea>`:`<input class="form-control" maxlength="300" type="${i===1?'tel':'text'}">`}</label>`).join('')}
      <div><button type="button" class="btn btn-light" data-cancel>取消</button>
        <button type="submit" class="btn btn-primary">保存</button></div>
    </fieldset></form>
    <div class="table-responsive" tabindex="0"><table><thead><tr>
      ${[...columns,'操作'].map(title=>`<th scope="col">${title}</th>`).join('')}
    </tr></thead><tbody></tbody></table></div>
  </section>`;
}

export async function bindTalent(view,mode) {
  const root = view.querySelector('[data-talent]');
  const find = selector=>root.querySelector(selector);
  const form = find('form'), inputs = [...form.querySelectorAll('input,textarea,select')];
  const search = find('[type=search]'), file = find('[data-cv]'), drop = find('.cv-drop');
  const progress=find('[data-progress]'), dashboard=find('[data-dashboard]');
  const excel=find('[data-excel]'), importButton=find('[data-import]'), exportButton=find('[data-export]');
  const body = find('tbody'), add = find('[data-new]');
  const status = message=>{
    const node=find('[role=status]');
    node.textContent=message;
    localize(node);
  };
  let rows, revision, editing, busy = false, visible=[];
  function draw() {
    const term = search.value.trim().toLowerCase();
    visible=[];
    body.innerHTML = rows.map((row,i)=>{
      if (progress.value && (row[9]||'blank')!==progress.value) return '';
      if (term && !row.some((value,j)=>(choices[j]?t(value):value).toLowerCase().includes(term))) return '';
      visible.push(row);
      return `<tr>${row.map((cell,j)=>`<td${choices[j]?'':' data-source-content'}>${e(cell)}</td>`).join('')}
        <td><button type="button" class="btn btn-light btn-sm" data-edit="${i}" aria-label="编辑">${icon('pencil-square')}</button>
        <button type="button" class="btn btn-light btn-sm text-danger" data-delete="${i}" aria-label="删除">${icon('trash')}</button></td></tr>`;
    }).join('') || `<tr><td colspan="${columns.length+1}">暂无数据</td></tr>`;
    find('.badge').textContent = visible.length;
    dashboard.innerHTML=talentDashboard(visible,rows.length);
    localize(dashboard);
    localize(body);
  }
  function lock(value) {
    busy=value;
    find('[data-upload]').disabled=add.disabled=drop.disabled=value || !form.hidden;
    find('fieldset').disabled=value;
    body.inert=value || !form.hidden;
    progress.disabled=search.disabled=importButton.disabled=exportButton.disabled=value || !form.hidden;
  }
  function edit(index, values=[]) {
    editing=index;
    inputs.forEach((input,i)=>{input.value=values[i] || '';});
    form.hidden=false;
    lock(false);
    status('请核对后保存，未识别的信息留空。');
    form.scrollIntoView({block:'center'});
    inputs[0].focus({preventScroll:true});
  }
  function close() {
    form.hidden=true;
    find('details').hidden=true;
    find('details').open=false;
    find('pre').textContent='';
    find('[data-name-note]').hidden=true;
    find('[data-name-note] strong').textContent='';
    find('[data-duration-note]').hidden=true;
    form.reset();
    lock(false);
    status('');
  }
  async function save(next) {
    if (next.length>2000) {status('最多保存2000条记录');return;}
    lock(true);
    status('正在保存…');
    try {
      if (mode==='live') {
        const result = await saveTalent(next,revision);
        if (typeof result.revision!=='string') throw new Error();
        revision=result.revision;
      } else localStorage.setItem(localKey,JSON.stringify(next));
      rows=next;
      search.value='';
      progress.value='';
      close();
      draw();
      status('已保存');
    } catch(error) {
      status(error.status===409?'数据已更新，请刷新后重试。':'保存失败，请重试。');
      lock(false);
    }
  }
  async function upload(cv) {
    if (!cv || drop.disabled) return;
    lock(true);
    status('正在读取简历…');
    try {
      const text=await readCV(cv);
      const {values,original,calculated}=extractCV(text);
      edit(-1,values);
      find('details').hidden=!text.trim();
      find('pre').textContent=text;
      find('[data-name-note]').hidden=!original;
      find('[data-name-note] strong').textContent=original || '';
      find('[data-duration-note]').hidden=!calculated;
      if (!values.some(Boolean)) status('未识别到文字信息，请手动填写或使用文字版简历。');
    } catch {
      lock(false);
      status('无法读取简历，请检查格式、大小或文件密码。');
    }
  }
  status('正在加载…');
  try {
    if (mode==='live') {
      ({rows,revision}=await readTalent());
      if (revision!==null && typeof revision!=='string') throw new Error();
    } else if (mode==='demo') rows=JSON.parse(localStorage.getItem(localKey)||'[]');
    else throw new Error();
    rows=rows.map(padRow);
    draw();
    lock(false);
    status('');
  } catch { status('同步失败'); return; }
  search.oninput=draw;
  progress.onchange=draw;
  find('[data-jump]').onclick=()=>find('[data-list]').scrollIntoView({block:'start'});
  exportButton.onclick=()=>exportTalentExcel(visible);
  importButton.onclick=()=>excel.click();
  excel.onchange=async()=>{
    const selected=excel.files[0];
    excel.value='';
    if (!selected || busy) return;
    lock(true);
    try {
      const imported=await readTalentExcel(selected);
      if (rows.length+imported.length>2000) alert(t('最多保存2000条记录'));
      else if (confirm(t('将追加 {count} 条记录，不覆盖已有数据。继续吗？',{count:imported.length}))) await save([...imported,...rows]);
    } catch { alert(t('无法导入，请使用导出的 Excel 格式。')); }
    finally {lock(false);}
  };
  add.onclick=()=>edit(-1);
  find('[data-upload]').onclick=drop.onclick=()=>file.click();
  file.onchange=()=>{upload(file.files[0]);file.value='';};
  drop.ondragover=event=>{event.preventDefault();drop.classList.add('over');};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=event=>{event.preventDefault();drop.ondragleave();upload(event.dataTransfer.files[0]);};
  find('[data-cancel]').onclick=close;
  body.onclick=event=>{
    const button=event.target.closest('button');
    if (!button || busy || !form.hidden) return;
    if (button.hasAttribute('data-edit')) edit(Number(button.dataset.edit),rows[button.dataset.edit]);
    else if (confirm(t('删除此候选人？'))) save(rows.filter((_,i)=>i!==Number(button.dataset.delete)));
  };
  form.onsubmit=event=>{
    event.preventDefault();
    if (busy) return;
    const row=inputs.map(input=>input.value.trim());
    if (!row.slice(0,9).some(Boolean)) {status('请至少填写一项。');return;}
    const invalid=inputs.find(input=>input.value.length>input.maxLength);
    if (invalid) {invalid.focus();status('内容过长，请缩短。');return;}
    const next=rows.slice();
    if (editing===-1) next.unshift(row);
    else next[editing]=row;
    save(next);
  };
}
