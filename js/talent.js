import { escapeHtml as e, icon } from './utils.js';
import { t } from './i18n.js';
import { readTalent, saveTalent } from './api.js';
import { parseCV, readCV } from './cv.js';

const columns = ['姓名','联系电话','所在地区','应聘岗位','学历','专业','工作年限','核心技能/专业特长','中文水平'];
const localKey = 'vnhr.demo.talent.v1';

export function renderTalent(mode) {
  // Keep original labels so switching languages preserves an open CV draft.
  return `<section data-talent class="panel">
    <header><div><a href="#idl">${icon('arrow-left')} IDL 招募</a>
      <h1>人才库 <span class="badge" data-no-translate></span></h1></div>
      <input type="search" class="form-control" placeholder="搜索候选人" aria-label="搜索候选人">
      <button type="button" data-new class="btn btn-primary" disabled>${icon('plus-lg')} 新增候选人</button>
    </header>
    <button class="cv-drop" disabled type="button">${icon('file-earmark-arrow-up')} 点击或拖入简历
      <small>PDF · DOCX · TXT · ≤ 10 MB</small></button>
    <input type="file" hidden accept=".pdf,.docx,.txt">
    <small>${mode==='demo'?'示例模式：仅保存在此浏览器。':'仅保存确认后的信息，不上传简历原件。'}</small>
    <p role="status" data-no-translate></p>
    <form hidden><fieldset>
      ${columns.map((name,i)=>`<label>${name}${i===7?'<textarea rows="3" maxlength="3000" class="form-control"></textarea>':`<input class="form-control" maxlength="300" type="${i===1?'tel':'text'}">`}</label>`).join('')}
      <div><button type="button" class="btn btn-light" data-cancel>取消</button>
        <button type="submit" class="btn btn-primary">保存</button></div>
    </fieldset></form>
    <div class="table-responsive" tabindex="0"><table><thead><tr>
      ${[...columns,'操作'].map(title=>`<th scope="col">${title}</th>`).join('')}
    </tr></thead><tbody data-no-translate></tbody></table></div>
  </section>`;
}

export async function bindTalent(view,mode) {
  const root = view.querySelector('[data-talent]');
  const find = selector=>root.querySelector(selector);
  const form = find('form'), inputs = [...form.querySelectorAll('input,textarea')];
  const search = find('[type=search]'), file = find('[type=file]'), drop = find('.cv-drop');
  const body = find('tbody'), add = find('[data-new]');
  const status = message=>{ find('[role=status]').textContent = t(message); };
  let rows, revision, editing, busy = false;
  function draw() {
    const term = search.value.trim().toLowerCase();
    let count=0;
    body.innerHTML = rows.map((row,i)=>{
      if (!row.some(value=>value.toLowerCase().includes(term))) return '';
      count++;
      return `<tr>${row.map(cell=>`<td>${e(cell)}</td>`).join('')}
        <td><button type="button" class="btn btn-light btn-sm" data-edit="${i}" aria-label="${t('编辑')}">${icon('pencil-square')}</button>
        <button type="button" class="btn btn-light btn-sm text-danger" data-delete="${i}" aria-label="${t('删除')}">${icon('trash')}</button></td></tr>`;
    }).join('') || `<tr><td colspan="10">${t('暂无数据')}</td></tr>`;
    find('.badge').textContent = count;
  }
  function lock(value) {
    busy=value;
    add.disabled=drop.disabled=value || !form.hidden;
    find('fieldset').disabled=value;
    body.inert=value || !form.hidden;
    search.disabled=value || !form.hidden;
  }
  function edit(index, values=[]) {
    editing=index;
    inputs.forEach((input,i)=>{input.value=values[i] || '';});
    form.hidden=false;
    lock(false);
    status('请核对后保存，未识别的信息留空。');
    inputs[0].focus();
  }
  function close() {
    form.hidden=true;
    form.reset();
    lock(false);
    status('');
  }
  async function save(next) {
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
      const values = parseCV(await readCV(cv));
      edit(-1,values);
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
    draw();
    lock(false);
    status('');
  } catch { status('同步失败'); return; }
  search.oninput=draw;
  add.onclick=()=>edit(-1);
  drop.onclick=()=>file.click();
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
    if (!row.some(Boolean)) {status('请至少填写一项。');return;}
    const invalid=inputs.find(input=>input.value.length>input.maxLength);
    if (invalid) {invalid.focus();status('内容过长，请缩短。');return;}
    const next=rows.slice();
    if (editing===-1) next.unshift(row);
    else next[editing]=row;
    save(next);
  };
}
