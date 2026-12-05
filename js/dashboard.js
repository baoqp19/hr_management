import { icon, number, percent, dateLabel, dateOffset, timeLabel, today, escapeHtml as e } from './utils.js';
import { renderCompletedActivities, bindCompletedActivities } from './completed-activities.js';
import { heading } from './utils.js';
import { dashboardReport } from './weekly-report-data.js';
import { moduleStore } from './module-store.js';
import { getTasks, getTaskState } from './task-store.js';
import { taskConnectionStrip } from './task-connection.js';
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

export function workModeStrip(sync) {
  const demo = sync.mode === 'demo';
  const unavailable = !['demo','live'].includes(sync.mode);
  return `<div class="mode-strip ${unavailable ? 'error' : demo ? '' : 'live'}"><span>${icon(unavailable ? 'exclamation-circle' : demo ? 'info-circle' : 'shield-check')}${t(unavailable ? '无法确认服务器数据模式，招聘数据暂不可用。请检查连接后刷新页面。' : demo ? '演示工作区 · 招聘使用示例数据，任务、培训及员工关系更改保存在此浏览器。' : '真实数据模式 · 招聘来自 Google Sheets；任务、培训及员工关系共享保存。')}</span><button data-action="settings">${t(demo ? '了解数据连接' : '连接设置')}</button></div>${demo ? '' : taskConnectionStrip()}`;
}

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

function dlTable(report, sync) {
  const rows = report.dl ? [...report.dl.groups, report.dl.total] : ['BU1','BU3','合计'].map(group => ({group}));
  return `<section class="panel weekly-dl"><div class="panel-head"><h2>${icon('people')}${t('DL 每周人力')}</h2><a href="#dl">${t('查看详情')}${icon('chevron-right')}</a></div>
    <div class="table-responsive"><table class="table weekly-metrics-table"><thead><tr>${['组别','编制','在职','本周入职','本周离职','满编率'].map(text=>`<th scope="col">${t(text)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr data-weekly-dl="${e(row.group)}"><th scope="row">${t(row.group)}</th>${['budget','active','newHires','resignations'].map(field=>`<td data-metric="${field}">${number(row[field])}</td>`).join('')}<td data-metric="achievement">${percent(row.achievement)}</td></tr>`).join('')}</tbody></table></div>
    <p class="weekly-source">${t('在职数据截至')} ${dateLabel(report.dl?.snapshotDate)} · ${statusLabel(sync,'dl')}<br>${t('满编率 = 在职 ÷ 编制 × 100%')} · ${t('入职 {hires}/7 天 · 离职 {leavers}/7 天',{hires:report.dl?.total.newHiresDays ?? 0,leavers:report.dl?.total.resignationsDays ?? 0})}${!report.dl ? `<br>${t('本周暂无可用的逐日 DL 数据。')}` : ''}</p></section>`;
}

function idlTable(report, sync) {
  return `<section class="panel weekly-idl"><div class="panel-head"><h2>${icon('person-badge')}${t('IDL 最新累计数据')}</h2><a href="#idl">${t('查看详情')}${icon('chevron-right')}</a></div><div class="table-responsive"><table class="table weekly-metrics-table"><thead><tr>${['组别','招募需求','已入职','待招募','达成率'].map(text=>`<th scope="col">${t(text)}</th>`).join('')}</tr></thead><tbody>${report.idl.rows.length ? report.idl.rows.map(row=>`<tr><th scope="row" data-source-content>${e(row.group)}</th>${['demand','hired','pending'].map(field=>`<td>${number(row[field])}</td>`).join('')}<td>${percent(row.achievement)}</td></tr>`).join('') : `<tr><td colspan="5" class="weekly-empty">${t('暂无 IDL 累计数据。')}</td></tr>`}</tbody></table></div><p class="weekly-source">${t('快照日期')} ${dateLabel(report.idl.date)} · ${statusLabel(sync,'idl')}<br>${t('IDL 显示最新累计值，不随报告周筛选，不代表本周新增。')}</p></section>`;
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
  const counts = [
    ['training','本周完成培训', moduleStore.loaded ? report.activities.counts.training : null, 'mortarboard'],
    ['relations','本周完成员关活动', moduleStore.loaded ? report.activities.counts.relations : null, 'people'],
    ['cases','本周咨询与异常', moduleStore.loaded ? report.cases.length : null, 'chat-left-text'],
    ['handled','本周记录中已处理', moduleStore.loaded ? report.cases.filter(row=>row.status === '已完成').length : null, 'check-circle'],
    ['tasks','本周完成任务', taskReady() ? report.completedTasks.length : null, 'list-check'],
  ];
  return heading('工作总览','每一项工作，井然有序。一起开启高效的一天。',`<button class="btn btn-light" data-action="export-all">${icon('download')}${t('导出任务')}</button><button class="btn btn-primary" data-action="new-task">${icon('plus-lg')}${t('新建任务')}</button>`) + workModeStrip(sync) + renderOverview(report,sync) + `<div class="weekly-report-toolbar"><label>${t('报告周')}<select class="form-select" data-report-week aria-label="${t('报告周')}">${report.weeks.map(start=>`<option value="${start}" ${start === report.start ? 'selected' : ''}>${periodLabel({start,end:dateOffset(6,start)})}</option>`).join('')}</select></label><div><button class="btn btn-light" data-report-refresh ${refreshing ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-report-capture aria-pressed="${capture}">${icon(capture ? 'arrows-angle-contract' : 'camera')}${t(capture ? '退出截图模式' : '报告截图模式')}</button></div></div>
    <article class="weekly-report" id="weekly-report"><header class="weekly-report-heading"><div><span class="weekly-report-brand">VN-HR · ${t('人力资源周报')}</span><h1>${t('每周工作与人力报告')}</h1><p>${periodLabel(report)} <span>· ${t('周六至周五')}</span></p></div><div class="weekly-report-stamp"><strong>${sync.mode === 'demo' ? t('示例数据') : sync.mode === 'live' ? t('真实数据模式') : t('连接状态不可用')}</strong><span>${t('报告查看日期')} ${dateLabel(asOf)}</span><button class="btn btn-light" data-action="settings">${t('连接设置')}</button></div></header>
    <div class="weekly-metrics-grid">${dlTable(report,sync)}${idlTable(report,sync)}</div>
    <div class="weekly-work-counts">${counts.map(([key,label,value,symbol])=>key === 'cases' ? `<div class="weekly-case-count" data-weekly-count="cases" role="group" aria-label="${t(label)}">${icon(symbol)}<div class="weekly-case-values">${[['consultations','本周咨询'],['exceptions','本周异常']].map(([type,title])=>`<div><strong data-weekly-case="${type}">${number(moduleStore.loaded ? report.caseCounts[type] : null)}</strong><span>${t(title)}</span></div>`).join('')}</div></div>` : `<div data-weekly-count="${key}">${icon(symbol)}<strong>${number(value)}</strong><span>${t(label)}</span></div>`).join('')}</div>
    <div class="weekly-details-grid">${renderCompletedActivities({week:report.start,asOf,reportMode:true})}${weeklyWorkTable(report)}</div>
    <footer class="weekly-report-footer"><span>${t('DL、工作与活动使用同一报告周；IDL 为最新累计。“—”表示缺失，不代表零。')}</span><span>${t('数据状态')} · ${t(activityStatus)}</span></footer></article>`;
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
