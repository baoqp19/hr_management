import { heading } from './utils.js';
import { t } from './i18n.js';

export function renderWorkItems() {
  return `<section data-work-items>${heading(t('工作事项')+'：','')}
    <div class="panel"><div class="table-responsive" role="region" tabindex="0" aria-label="${t('工作事项')}">
      <table class="table work-items-table"><thead><tr>${['项目','工作内容','负责人','完成时间','完成进度'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead>
      <tbody><tr><td colspan="5" class="text-center text-muted p-5">${t('暂无数据')}</td></tr></tbody></table>
    </div></div></section>`;
}
