import { icon, number, dateLabel, dateOffset, timeLabel, today, escapeHtml as e } from './utils.js';
import { renderCompletedActivities, bindCompletedActivities } from './completed-activities.js';
import { heading } from './utils.js';
import { dashboardReport } from './weekly-report-data.js';
import { moduleStore } from './module-store.js';
import { getTasks, getTaskState } from './task-store.js';
import { sourceSummary } from './recruitment-data.js';
import { labels, t } from './i18n.js';

let selectedWeek = '';
let capture = false;
const escapeHandlers = new WeakMap();
const periodLabel = report => `${dateLabel(report.start)} – ${dateLabel(report.end)}`;
const statusLabel = (sync, module) => {
  const state = sync.get(module);
  return `${sync.mode === 'demo' ? t('示例数据') + ' · ' : ''}${e(labels.sync[state.status] || labels.sync.idle)}${state.lastSuccess ? ` · ${timeLabel(state.lastSuccess)}` : ''}`;
};
const moduleReady = () => moduleStore.loaded ? '' : t(moduleStore.status === 'error' ? '同步失败' : '正在加载…');
const taskReady = () => ['local','connected'].includes(getTaskState().status);

function overviewCard({key,href=key,title,subtitle,symbol,color='',metrics,foot}) {
  return `<a href="#${href}" class="module-card" data-overview="${key}"><div class="module-card-top"><span class="kpi-icon ${color}">${icon(symbol)}</span><div><h3>${t(title)}</h3><small>${subtitle}</small></div>${icon('chevron-right')}</div><div class="module-data">${metrics.map(([label,value,field])=>`<div><strong data-overview-metric="${field}">${number(value)}</strong>${t(label)}</div>`).join('')}</div><div class="module-foot"><span>${foot}</span><span>${t('查看详情')}</span></div></a>`;
}

function renderOverview(report,sync) {
  const training = moduleStore.rows('training');
  const relations = moduleStore.rows('relations');
  const total = sourceSummary(report.idl.rows);
  const moduleStatus = t(moduleStore.error ? '同步失败' : moduleStore.status === 'loading' ? '正在加载…' : moduleStore.loaded ? (moduleStore.mode === 'demo' ? '示例工作区' : '共享团队工作区') : '尚未同步');
  const saved = rows => moduleStore.loaded ? rows.length : null;
  const cards = [
    {key:'dl',title:'DL 招募',subtitle:'DIRECT LABOR',symbol:'person-plus',metrics:[['在职人数',report.dl?.total.active,'active'],['本周入职',report.dl?.total.newHires,'newHires']],foot:statusLabel(sync,'dl')},
    {key:'idl',title:'IDL 招募',subtitle:`INDIRECT LABOR · ${t('最新累计')}`,symbol:'person-badge',color:'purple',metrics:[['已入职',total?.hired,'hired'],['招聘需求',total?.demand,'demand']],foot:statusLabel(sync,'idl')},
    {key:'training',title:'培训管理',subtitle:'LEARNING & DEVELOPMENT',symbol:'mortarboard',color:'green',metrics:[['培训计划',saved(training),'plans'],['已完成',saved(training.filter(row=>row.status === '已完成')),'done']],foot:`${t('全部记录')} · ${moduleStatus}`},
    {key:'relations',title:'员工关系',subtitle:'EMPLOYEE RELATIONS',symbol:'people',color:'orange',metrics:[['服务与活动',saved(relations),'records'],['已完成',saved(relations.filter(row=>row.status === '已完成')),'done']],foot:`${t('全部记录')} · ${moduleStatus}`},
    {key:'cases',href:'relations',title:'咨询与异常处理',subtitle:periodLabel(report),symbol:'chat-left-text',color:'purple',metrics:[['本周咨询',moduleStore.loaded ? report.caseCounts.consultations : null,'consultations'],['本周异常',moduleStore.loaded ? report.caseCounts.exceptions : null,'exceptions']],foot:moduleStatus},
  ];
  return `<section class="dashboard-overview" aria-labelledby="dashboard-overview-title"><div class="section-heading"><h2 id="dashboard-overview-title">${t('职能概览')}</h2><span>${t('各项工作动态，一目了然')}</span></div><div class="module-grid dashboard-overview-grid">${cards.map(overviewCard).join('')}</div></section>`;
}

function weeklyWorkTable(report) {
  return `<section class="panel weekly-work"><div class="panel-head"><div><h2>${icon('list-check')}${t('本周工作与咨询异常')}</h2><p>${t('咨询按记录日期；任务按截止或完成日期，状态为当前状态。')}</p></div><a href="#tasks">${t('工作任务')}${icon('chevron-right')}</a></div>
    ${!taskReady() || moduleStore.error ? `<p class="weekly-source weekly-warning">${t('部分工作数据尚未同步，请检查连接。')} ${moduleReady()}</p>` : ''}
    <div class="table-responsive"><table class="table weekly-work-table"><thead><tr>${['工作事项','负责人','日期','状态'].map(text=>`<th scope="col">${t(text)}</th>`).join('')}</tr></thead><tbody>${report.rows.length ? report.rows.map(row=>`<tr><td><a data-user-content href="#${row.kind === 'case' ? 'relations' : 'tasks'}">${e(row.title)}</a><small>${row.kind === 'case' ? t(row.type) : e(labels.categories[row.category] || '')}</small></td><td data-user-content>${e(row.owner)}</td><td>${dateLabel(row.date)}</td><td><span class="tag ${['done','已完成'].includes(row.status) ? 'green' : 'orange'}">${e(labels.statuses[row.status] || t(row.status))}</span></td></tr>`).join('') : `<tr><td colspan="4" class="weekly-empty">${moduleReady() || t('本周暂无工作或咨询异常记录。')}</td></tr>`}</tbody></table></div></section>`;
}

export function renderDashboard(sync, {asOf = today()} = {}) {
  const report = dashboardReport(sync, moduleStore.entries, getTasks(), {week:selectedWeek,asOf});
  const refreshing = ['dl','idl'].some(module=>sync.get(module).status === 'loading') || ['loading','saving'].includes(moduleStore.status);
  const activityStatus = moduleStore.error ? '同步失败' : ['loading','saving'].includes(moduleStore.status) ? '正在加载…' : moduleStore.loaded ? '已加载活动' : '正在加载…';
  return heading('工作总览','每一项工作，井然有序。一起开启高效的一天。',`<button class="btn btn-light" data-action="settings">${icon('plug')}${t('连接设置')}</button><button class="btn btn-light" data-action="export-all">${icon('download')}${t('导出任务')}</button><button class="btn btn-primary" data-action="new-task">${icon('plus-lg')}${t('新建任务')}</button>`) + renderOverview(report,sync) + `<div class="weekly-report-toolbar"><label>${t('报告周')}<select class="form-select" data-report-week aria-label="${t('报告周')}">${report.weeks.map(start=>`<option value="${start}" ${start === report.start ? 'selected' : ''}>${periodLabel({start,end:dateOffset(6,start)})}</option>`).join('')}</select></label><div><button class="btn btn-light" data-report-refresh ${refreshing ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-report-capture aria-pressed="${capture}">${icon(capture ? 'arrows-angle-contract' : 'camera')}${t(capture ? '退出截图模式' : '报告截图模式')}</button></div></div>
    <article class="weekly-report" id="weekly-report">
    <div class="weekly-details-grid">${renderCompletedActivities({week:report.start,asOf,reportMode:true})}${weeklyWorkTable(report)}</div>
    <footer class="weekly-report-footer"><span>${t('工作与活动按所选报告周显示。')}</span><span>${t('数据状态')} · ${t(activityStatus)}</span></footer></article>`;
}

export function updateReportCapture(active = false) {
  if (!active) capture=false;
  document.body.classList.toggle('weekly-report-capture',active && capture);
}

export function bindDashboard(render, sync) {
  bindCompletedActivities(render);
  document.querySelector('[data-report-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;render();});
  document.querySelector('[data-report-refresh]')?.addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await Promise.allSettled([sync.refreshAll(),moduleStore.load({refresh:true})]); }
    finally { if(button.isConnected)button.disabled=false; }
  });
  document.querySelector('[data-report-capture]')?.addEventListener('click',()=>{
    capture=!capture;
    render();
    window.scrollTo?.(0,0);
    document.querySelector('[data-report-capture]')?.focus({preventScroll:true});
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
