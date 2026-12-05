import { icon, number, percent, dateLabel, dateOffset, today, escapeHtml as e } from './utils.js';
import { renderCompletedActivities, bindCompletedActivities } from './completed-activities.js';
import { heading } from './utils.js';
import { dashboardReport } from './weekly-report-data.js';
import { moduleStore } from './module-store.js';
import { getTasks, getTaskState } from './task-store.js';
import { sourceSummary } from './recruitment-data.js';
import { labels, t, getLocale } from './i18n.js';
import {turnoverRate} from './idl-turnover-data.js';
import {relationsSummaryStore} from './relations-summary-store.js';
import {relationsWeek} from './relations-summary-model.js';
import {downloadReportImage,reportImageBusy,cancelReportImageExport} from './report-image.js';

let selectedWeek = '';
let capture = false;
let imageMessage = '';
const escapeHandlers = new WeakMap();
const periodLabel = report => `${dateLabel(report.start)} – ${dateLabel(report.end)}`;
const moduleReady = () => moduleStore.loaded ? '' : t(moduleStore.status === 'error' ? '同步失败' : '正在加载…');
const taskReady = () => ['local','connected'].includes(getTaskState().status);

function overviewMetric(value,field) {
  if (field==='turnoverRate') return typeof value==='number' && Number.isFinite(value) ? `${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(value*100)}%` : '—';
  return field==='achievement' ? percent(value) : number(value);
}

function overviewCard({key,href=key,title,subtitle,symbol,color='',metrics}) {
  return `<a href="#${href}" class="module-card" data-overview="${key}"><div class="module-card-top"><span class="kpi-icon ${color}">${icon(symbol)}</span><div><h3>${t(title)}</h3>${subtitle ? `<small>${subtitle}</small>` : ''}</div>${icon('chevron-right')}</div><div class="module-data">${metrics.map(([label,value,field])=>`<div><strong data-overview-metric="${field}">${overviewMetric(value,field)}</strong>${t(label)}</div>`).join('')}</div></a>`;
}

function renderOverview(report,sync) {
  const training = moduleStore.rows('training');
  const relations = moduleStore.rows('relations');
  const total = sourceSummary(report.idl.rows);
  const turnover=sync.get('idl').data?.turnover;
  const turnoverTotal=turnover?.records?.find(row=>row.isTotal);
  const dlTotal=report.dl?.total;
  const dlPending=Number.isSafeInteger(dlTotal?.budget) && Number.isSafeInteger(dlTotal?.active)
    ? Math.max(0,dlTotal.budget-dlTotal.active) : null;
  const caseSummary=relationsSummaryStore.loaded ? relationsWeek(relationsSummaryStore.data,{week:report.start}) : null;
  const saved = rows => moduleStore.loaded ? rows.length : null;
  const cards = [
    {key:'dl',title:'DL 招募',symbol:'person-plus',metrics:[['已入职',dlTotal?.active,'hired'],['招聘需求',dlTotal?.budget,'demand'],['达成率',dlTotal?.achievement,'achievement'],['待招募',dlPending,'pending']]},
    {key:'dl-turnover',href:'dl',title:'DL离职情况',subtitle:periodLabel(report),symbol:'person-dash',color:'orange',metrics:[['在职',dlTotal?.active,'active'],['离职',dlTotal?.resignations,'resignations'],['离职率',turnoverRate(dlTotal),'turnoverRate']]},
    {key:'idl',title:'IDL 招募',symbol:'person-badge',color:'purple',metrics:[['已入职',total?.hired,'hired'],['招聘需求',total?.demand,'demand'],['达成率',total?.achievement,'achievement'],['待招募',total?.pending,'pending']]},
    {key:'idl-turnover',href:'idl',title:'IDL离职情况',subtitle:`${e(turnover?.period || '—')}${turnover?.error ? ` · ${t('同步失败')}` : ''}`,symbol:'person-dash',color:'orange',metrics:[['在职',turnoverTotal?.active,'active'],['离职',turnoverTotal?.resignations,'resignations'],['离职率',turnoverRate(turnoverTotal),'turnoverRate']]},
    {key:'training',title:'培训管理',symbol:'mortarboard',color:'green',metrics:[['培训计划',saved(training),'plans'],['已完成',saved(training.filter(row=>row.status === '已完成')),'done']]},
    {key:'relations',title:'员工关系',symbol:'people',color:'orange',metrics:[['服务与活动',saved(relations),'records'],['已完成',saved(relations.filter(row=>row.status === '已完成')),'done']]},
    {key:'cases',href:'relations',title:'咨询与异常处理',subtitle:`${periodLabel(report)}${relationsSummaryStore.error ? ` · ${t('同步失败')}` : ''}`,symbol:'chat-left-text',color:'purple',metrics:[['本周咨询',caseSummary?.consultations,'consultations'],['本周投诉',caseSummary?.complaints,'complaints']]},
  ];
  return `<section class="dashboard-overview" aria-labelledby="dashboard-overview-title"><div class="section-heading"><h2 id="dashboard-overview-title">${t('职能概览')}</h2><span>${t('各项工作动态，一目了然')}</span></div><div class="module-grid dashboard-overview-grid">${cards.map(overviewCard).join('')}</div></section>`;
}

function weeklyWorkTable(report) {
  return `<section class="panel weekly-work"><div class="panel-head"><div><h2>${icon('list-check')}${t('本周工作与咨询异常')}</h2></div><a href="#tasks">${t('工作任务')}${icon('chevron-right')}</a></div>
    ${!taskReady() || moduleStore.error ? `<p class="weekly-source weekly-warning">${t('部分工作数据尚未同步，请检查连接。')} ${moduleReady()}</p>` : ''}
    <div class="table-responsive"><table class="table weekly-work-table"><thead><tr>${['工作事项','负责人','日期','状态'].map(text=>`<th scope="col">${t(text)}</th>`).join('')}</tr></thead><tbody>${report.rows.length ? report.rows.map(row=>`<tr><td><a data-user-content href="#${row.kind === 'case' ? 'relations' : 'tasks'}">${e(row.title)}</a><small>${row.kind === 'case' ? t(row.type) : e(labels.categories[row.category] || '')}</small></td><td data-user-content>${e(row.owner)}</td><td>${dateLabel(row.date)}</td><td><span class="tag ${['done','已完成'].includes(row.status) ? 'green' : 'orange'}">${e(labels.statuses[row.status] || t(row.status))}</span></td></tr>`).join('') : `<tr><td colspan="4" class="weekly-empty">${moduleReady() || t('本周暂无工作或咨询异常记录。')}</td></tr>`}</tbody></table></div></section>`;
}

function renderReportToolbar(report,refreshing) {
  const busy=reportImageBusy();
  const downloadLabel=t(busy ? '正在生成图片…' : '下载报告图片');
  const captureLabel=t(capture ? '退出截图模式' : '报告截图模式');
  return `<div class="weekly-report-toolbar">
    ${capture ? '' : `<label>${t('报告周')}<select class="form-select" data-report-week aria-label="${t('报告周')}">${report.weeks.map(start=>`<option value="${start}" ${start === report.start ? 'selected' : ''}>${periodLabel({start,end:dateOffset(6,start)})}</option>`).join('')}</select></label>`}
    <div>
      ${capture ? `<button class="btn btn-primary" data-report-download data-report-week-start="${report.start}" title="${downloadLabel}" aria-label="${downloadLabel}" aria-busy="${busy}" ${refreshing || !moduleStore.loaded || busy ? 'disabled' : ''}>${icon(busy ? 'arrow-repeat' : 'download')}</button>` : `<button class="btn btn-light" data-report-refresh ${refreshing ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button>`}
      <button class="btn ${capture ? 'btn-light' : 'btn-primary'}" data-report-capture aria-pressed="${capture}" title="${captureLabel}" aria-label="${captureLabel}">${icon(capture ? 'x-lg' : 'camera')}${capture ? '' : captureLabel}</button>
    </div>
    ${capture && imageMessage ? `<span class="report-image-message" role="status">${t(imageMessage)}</span>` : ''}
  </div>`;
}

export function renderDashboard(sync, {asOf = today()} = {}) {
  const report = dashboardReport(sync, moduleStore.entries, getTasks(), {week:selectedWeek,asOf});
  report.weeks=[...new Set([...report.weeks,...(relationsSummaryStore.data?.weeks || []).map(row=>row.start)])].sort().reverse();
  const refreshing = ['dl','idl'].some(module=>sync.get(module).status === 'loading') || ['loading','saving'].includes(moduleStore.status);
  const activityStatus = moduleStore.error ? '同步失败' : ['loading','saving'].includes(moduleStore.status) ? '正在加载…' : moduleStore.loaded ? '已加载活动' : '正在加载…';
  return heading('工作总览','',`<button class="btn btn-light" data-action="settings">${icon('plug')}${t('连接设置')}</button><button class="btn btn-light" data-action="export-all">${icon('download')}${t('导出任务')}</button><button class="btn btn-primary" data-action="new-task">${icon('plus-lg')}${t('新建任务')}</button>`) + renderOverview(report,sync) + renderReportToolbar(report,refreshing) + `
    <article class="weekly-report" id="weekly-report">
    <div class="weekly-details-grid">${renderCompletedActivities({week:report.start,asOf,reportMode:true})}${weeklyWorkTable(report)}</div>
    <footer class="weekly-report-footer"><span class="ms-auto">${t('数据状态')} · ${t(activityStatus)}</span></footer></article>`;
}

export function updateReportCapture(active = false) {
  if (!active) capture=false;
  if (!capture || !moduleStore.loaded) cancelReportImageExport();
  if (!capture) imageMessage='';
  document.body.classList.toggle('weekly-report-capture',active && capture);
}

export function bindDashboard(render, sync) {
  bindCompletedActivities(render);
  document.querySelector('[data-report-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;render();});
  document.querySelector('[data-report-refresh]')?.addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await Promise.allSettled([sync.refreshAll(),moduleStore.load({refresh:true}),relationsSummaryStore.load({refresh:true})]); }
    finally { if(button.isConnected)button.disabled=false; }
  });
  document.querySelector('[data-report-capture]')?.addEventListener('click',()=>{
    capture=!capture;
    render();
    window.scrollTo?.(0,0);
    document.querySelector('[data-report-capture]')?.focus({preventScroll:true});
  });
  document.querySelector('[data-report-download]')?.addEventListener('click',async()=>{
    if (reportImageBusy()) return;
    const start=document.querySelector('[data-report-download]').dataset.reportWeekStart;
    imageMessage='';
    const operation=downloadReportImage({
      overview:document.querySelector('.dashboard-overview'),report:document.querySelector('#weekly-report'),
      week:{start,end:dateOffset(6,start)},
    });
    render();
    try { if(await operation) imageMessage='已开始下载报告图片'; }
    catch(error) { imageMessage=error.message === 'REPORT_IMAGE_TOO_LARGE' ? '报告过长，无法生成单张图片，请减少本周记录后重试。' : error.message === 'REPORT_IMAGE_PHOTO' ? '有活动照片未能加载，请刷新后重新下载。' : '无法生成报告图片，请重试。'; }
    finally { if(capture) render(); }
  });
  // Sync can rerender the focused button, leaving focus on body. Listen once on
  // the document so Escape still works after an automatic refresh.
  const doc=document;
  if(!escapeHandlers.has(doc)) doc.addEventListener('keydown',event=>{
    if(event.key === 'Escape' && capture && doc.body.classList.contains('weekly-report-capture') && !doc.querySelector('dialog[open],.modal.show')) {
      capture=false;escapeHandlers.get(doc)();doc.querySelector('[data-report-capture]')?.focus({preventScroll:true});
    }
  });
  escapeHandlers.set(doc,render);
}
