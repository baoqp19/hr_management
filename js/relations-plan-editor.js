import { fetchActivityPhotos, saveActivityField } from './api.js';
import { prepareModulePhoto, validateModulePhotos, maxModulePhotos } from './module-photos.js';
import { escapeHtml as e } from './utils.js';
import { t } from './i18n.js';

export function editActivityField(row, field, count, { mode, demoKey, scope, storage }, onSaved) {
  const dialog = document.createElement('dialog');
  const images = field === 'photos';
  const key = demoKey + '.' + field + '.' + row.id;
  const title = t(images ? '活动图片' : '参加人数');
  dialog.className = 'plan-editor';
  dialog.setAttribute('aria-labelledby','plan-editor-title');
  dialog.innerHTML = `<form>
    <h2 id="plan-editor-title">${title}</h2>
    <p data-source-content>${row.period ?? t('{month}月',{month:row.month})} · ${e(row.name)}</p>
    <fieldset>${images ? `
      <div class="plan-gallery"></div>
      <input type="file" hidden accept="image/jpeg,image/png,image/webp">
      <button type="button" class="btn btn-outline-primary" data-add>${t('添加照片')}</button>
      <small>${t('每项活动最多上传 4 张照片。')}</small>`
      : `<input type="number" class="form-control" autofocus aria-label="${title}" min="0" max="1000000" step="1" value="${e(String(count ?? ''))}">`}
    </fieldset>
    <output role="status"></output>
    <footer><button type="button" class="btn btn-light" data-cancel>${t('取消')}</button>
      <button class="btn btn-primary" type="submit">${t('保存')}</button></footer>
    </form>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const input = find('input');
  let photos = [];
  let replaceIndex = -1;
  let saving = false;
  function lock(busy, message = '') {
    find('fieldset').disabled = busy;
    find('[type=submit]').disabled = busy;
    find('output').textContent = t(message);
  }
  function gallery() {
    find('.plan-gallery').innerHTML = photos.map((photo, i) => `<figure>
      <img src="${photo.dataUrl}" alt="${e(photo.name)}" data-source-content>
      <figcaption><button type="button" class="btn btn-sm btn-light" data-replace="${i}">${t('更换照片')}</button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-remove="${i}">${t('移除照片')}</button></figcaption>
    </figure>`).join('');
    find('[data-add]').disabled = photos.length >= maxModulePhotos;
  }
  async function loadPhotos() {
    lock(true,'正在加载…');
    try {
      const value = mode === 'demo' ? JSON.parse(storage().getItem(key) || '[]') : (await fetchActivityPhotos(row.id, scope)).photos;
      photos = validateModulePhotos(value);
      gallery();
      lock(false);
    } catch {
      find('output').innerHTML = `<button type="button" class="btn btn-link">${t('加载失败，点击重试')}</button>`;
      find('output button').onclick = loadPhotos;
    }
  }
  if (images) {
    find('fieldset').onclick = event => {
      const {remove,replace,add} = event.target.dataset;
      if (remove !== undefined) {
        photos.splice(Number(remove),1);
        gallery();
      } else if (replace !== undefined || add !== undefined) {
        replaceIndex = replace === undefined ? -1 : Number(replace);
        input.multiple = replaceIndex === -1;
        input.click();
      }
    };
    input.onchange = async () => {
      const files = [...input.files];
      input.value = '';
      if (replaceIndex < 0 && photos.length + files.length > maxModulePhotos) return lock(false,'每项活动最多上传 4 张照片。');
      lock(true,'正在处理照片…');
      try {
        const prepared = [];
        for (const file of files) prepared.push(await prepareModulePhoto(file));
        if (replaceIndex === -1) photos.push(...prepared);
        else if (prepared.length) photos[replaceIndex] = prepared[0];
        gallery();
        lock(false);
      } catch (error) {
        lock(false, error.message === 'MODULE_PHOTO_TYPE' ? '请选择 JPG、PNG 或 WebP 图片。'
          : error.message === 'MODULE_PHOTO_SIZE' ? '图片过大，请选择小于 15 MB 的图片。' : '无法读取图片，请重新选择有效图片。');
      }
    };
    loadPhotos();
  }
  find('form').onsubmit = async event => {
    event.preventDefault();
    if (find('fieldset').disabled) return;
    const value = images ? photos : input.value === '' ? null : Number(input.value);
    saving = true;
    find('[data-cancel]').disabled = true;
    lock(true,'正在保存…');
    try {
      if (mode === 'demo') storage().setItem(key, JSON.stringify(value));
      else {
        const result = await saveActivityField(row.id, field, value, scope);
        if (!result.saved || result.id !== row.id) throw Error();
      }
    } catch {
      saving = false;
      find('[data-cancel]').disabled = false;
      lock(false,'保存失败，请重试。');
      return;
    }
    dialog.close();
    onSaved(value);
  };
  find('[data-cancel]').onclick = () => dialog.close();
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  return dialog;
}
