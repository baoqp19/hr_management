import { seedInstructorStore } from './seed-instructors-store.js';
import { colors } from './charts.js';
import { seedTotals, seedFields } from './seed-instructors-model.js';
import { icon, number, percent, dateLabel, dateOffset, today, animatedNumber, escapeHtml as e } from './utils.js';
import { renderCompletedActivities, bindCompletedActivities } from './completed-activities.js';
import { heading } from './utils.js';
import { dashboardReport } from './weekly-report-data.js';
import { moduleStore } from './module-store.js';
import { getTasks } from './task-store.js';
import { sourceSummary } from './recruitment-data.js';
import { t, getLocale } from './i18n.js';
import {turnoverRate} from './idl-turnover-data.js';
import {turnoverImportStore} from './turnover-import-store.js';
import {turnoverPeriodLabel} from './idl-turnover.js';
import {relationsSummaryStore} from './relations-summary-store.js';
import {relationsWeek} from './relations-summary-model.js';
import {downloadReportImage,reportImageBusy,cancelReportImageExport} from './report-image.js';
import {reportImageTitle} from './report-image.js';
import {comparisonPanel} from './overview-comparison.js';
import {relationSection} from './module-model.js';
import {dlWeeklyReport} from './dl-weekly-data.js';

let selectedWeek = '';
let capture = false;
let imageMessage = '';
const escapeHandlers = new WeakMap();
const periodLabel = report => `${dateLabel(report.start)} – ${dateLabel(report.end)}`;

function renderWeekPicker(report) {
  return `<label class="report-board-week">${icon('calendar3')}<select data-report-week aria-label="${t('报告周')}">${report.weeks.map(start=>`<option value="${start}" ${start===report.start ? 'selected' : ''}>${periodLabel({start,end:dateOffset(6,start)})}</option>`).join('')}</select>${icon('chevron-down')}</label>`;
}

function overviewMetric(value,field) {
  if (field==='turnoverRate') return typeof value==='number' && Number.isFinite(value) ? `${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(value*100)}%` : '—';
  return field==='achievement' ? percent(value) : number(value);
}

function rateArc(value, stroke = colors.target) {
  const progress = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) * 100 : 0;
  // The PNG renderer can clone SVG children without their stylesheet rules.
  return `<svg class="rate-arc" aria-hidden="true" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="44" fill="none" stroke="${colors.track}" stroke-width="10"/>
    <circle cx="50" cy="50" r="44" fill="none" stroke="${stroke}" stroke-width="10" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100-progress}"/>
  </svg>`;
}

function overviewCard({key,href=key,title,subtitle,symbol,color='',metrics,content=''}) {
  const staffing=['dl','idl','dl-turnover','idl-turnover'].includes(key);
  const symbols={hired:'person-check',demand:'people',achievement:'bullseye',pending:'hourglass-split',active:'person-badge',resignations:'person-dash',turnoverRate:'graph-down',plans:'journal-bookmark',done:'check2-circle',records:'calendar-event',consultations:'chat-dots',complaints:'chat-left-text'};
  const values=`<div class="module-data">${metrics.map(([label,value,field,unit])=>{
    const percentage=['achievement','turnoverRate'].includes(field);
    const total=metrics.find(([, ,name])=>['plans','records'].includes(name))?.[1];
    const ratio=field==='achievement' ? value : field==='done' && typeof total==='number' && total>0 && typeof value==='number' ? value/total : null;
    const meter=typeof ratio==='number' && Number.isFinite(ratio) ? `<div class="overview-meter" role="meter" aria-label="${e(t(label))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,Math.max(0,ratio*100))}" aria-valuetext="${e(percent(ratio))}"><span data-overview-fill style="width:${Math.min(100,Math.max(0,ratio*100))}%"></span></div>` : '';
    const amount = `<strong data-overview-metric="${field}" data-count-digits="${field==='turnoverRate'?2:1}">${animatedNumber(value,{format:percentage?'percent':'number',text:overviewMetric(value,field)})}</strong>`;
    if (unit) return `<div data-overview-cell><span class="overview-metric-label">${t(label)}</span><span class="staffing-amount">${amount} ${t(unit)}</span></div>`;
    if (staffing) {
      const ring = percentage && key !== 'dl';
      const display = ring
        ? `<span class="overview-rate-ring">${rateArc(value, field==='turnoverRate' ? colors.blue : colors.target)}${amount}</span>`
        : `<span class="staffing-amount">${amount}${percentage?'':' '+t('人')}</span>`;
      return `<div data-overview-cell><span class="overview-metric-label">${t(label)}</span>${display}</div>`;
    }
    return `<div data-overview-cell>${amount}<span class="overview-metric-label">${icon(symbols[field] || 'bar-chart')}${t(label)}</span>${meter}</div>`;
  }).join('')}${staffing ? content : ''}</div>`;
  return `<a href="#${href}" class="module-card${staffing?' staffing-overview':''}" data-overview="${key}"><span class="overview-watermark" aria-hidden="true">${icon(symbol)}</span><div class="module-card-top"><span class="kpi-icon ${color}">${icon(symbol)}</span><div><h3>${t(title)}</h3>${subtitle ? `<small>${subtitle}</small>` : ''}</div>${icon('chevron-right')}</div>${content && !staffing ? `<div class="module-card-body">${values}${content}</div>` : values}</a>`;
}

function hiringChannels(channels = []) {
  return `<div class="overview-channels"><b>${t('入职渠道占比')}</b><div>${['直招','派驻','劳务'].map(label=>{
    const channel = channels.find(item => item.label===label);
    return `<div><span>${t(label)}</span><b>${number(channel?.count)}${channel?.count==null?'':' '+t('人')}</b><span>${percent(channel?.share)}</span></div>`;
  }).join('')}</div></div>`;
}

function renderOverview(report,sync,asOf) {
  const training = moduleStore.rows('training');
  const relations = moduleStore.rows('relations').filter(row=>relationSection(row)==='activities');
  const total = sourceSummary(report.idl.rows);
  const turnover=turnoverImportStore.currentWeeks[0];
  const turnoverTotal=turnover?.records?.find(row=>row.isTotal);
  const dlTotal=report.dl?.total;
  const previousDL=sync.get('dl').data?.layout==='dl-weekly' ? dlWeeklyReport(sync.get('dl').data.records,{week:dateOffset(-7,report.start),asOf}).total : null;
  const previousIDL=turnover && turnoverImportStore.currentWeeks.find(row=>row.start===dateOffset(-7,turnover.start));
  const previousIDLTotal=previousIDL?.records?.find(row=>row.isTotal);
  const change=(current,previous)=>{
    const delta=Number.isFinite(current)&&Number.isFinite(previous) ? current-previous : null;
    return `<div class="overview-week-change ${delta===null?'':delta>0?'is-up':delta<0?'is-down':'is-flat'}"><b>${delta===null?'—':`${delta>0?'+':''}${animatedNumber(delta)} ${t('人')}`}</b><span>${t('较上周')}</span></div>`;
  };
  const events=moduleStore.rows('relations').filter(row=>row.date && row.date>=report.start && row.date<=report.end);
  const eventCount=section=>saved(events.filter(row=>row.relationSection===section));
  const caseSummary=relationsSummaryStore.loaded ? relationsWeek(relationsSummaryStore.data,{week:report.start}) : null;
  const saved = rows => moduleStore.loaded ? rows.length : null;
  const seedValues = seedInstructorStore.loaded ? seedTotals(seedInstructorStore.current().rows) : [];
  const seedLabels = ["参加人数","初级培养中","初级培养完成","中级培养中","中级培养完成","离职"];
  const cards = [
    {key:'dl',title:'DL 招募',symbol:'people-fill',content:hiringChannels(report.dl?.channels),metrics:[['计划',dlTotal?.demand,'demand'],['入职',dlTotal?.channelHires ?? dlTotal?.newHires,'hired'],['达成率',dlTotal?.recruitmentRate,'achievement']]},
    {key:'dl-turnover',href:'dl',title:'DL离职情况',subtitle:periodLabel(report),symbol:'person-dash',color:'orange',metrics:[['在职',dlTotal?.active,'active'],['离职',dlTotal?.resignations,'resignations'],['离职率',turnoverRate(dlTotal),'turnoverRate']]},
    {key:'idl',title:'IDL 招募',symbol:'people-fill',color:'purple',metrics:[['已入职',total?.hired,'hired'],['招聘需求',total?.demand,'demand'],['达成率',total?.achievement,'achievement'],['待招募',total?.pending,'pending']]},
    {key:'idl-turnover',href:'idl',title:'IDL离职情况',subtitle:`${e(turnover?turnoverPeriodLabel(turnover):periodLabel(report))}${turnoverImportStore.error ? ` · ${t('同步失败')}` : ''}`,symbol:'person-dash',color:'orange',metrics:[['在职',turnoverTotal?.active,'active'],['离职',turnoverTotal?.resignations,'resignations'],['离职率',turnoverRate(turnoverTotal),'turnoverRate']]},
    {key:'training',title:'培训管理',symbol:'mortarboard',color:'green',metrics:[['培训计划',saved(training),'plans'],['已完成',saved(training.filter(row=>row.status === '已完成')),'done']]},
    {key:'relations',title:'员工关系',symbol:'people',color:'orange',metrics:[['服务与活动',saved(relations),'records'],['已完成',saved(relations.filter(row=>row.status === '已完成')),'done']]},
    {key:'seed-instructors',href:'training',title:'种子教官',subtitle:seedInstructorStore.error ? t('同步失败') : 'BU3',symbol:'person-workspace',color:'purple',
      metrics:seedFields.map((field,index)=>[seedLabels[index],seedValues[index],field])},
    {key:'cases',href:'relations',title:'员关数据',subtitle:`${periodLabel(report)}${relationsSummaryStore.error ? ` · ${t('同步失败')}` : ''}`,symbol:'chat-left-text',color:'purple',metrics:[
      ['咨询',caseSummary?.consultations,'consultations','次'],['投诉',caseSummary?.complaints,'complaints','件'],
      ['惩处',eventCount('penalty'),'penalties','次'],['工伤',eventCount('injury'),'injuries','起']
    ]},
  ];
  const progressCard=card=>{
    if(!['training','relations'].includes(card.key))return overviewCard(card);
    const rows=card.key==='training' ? training : relations;
    const done=rows.filter(row=>row.status==='已完成').length;
    const ratio=rows.length ? done/rows.length : 0;
    const counts=rows.filter(row=>Number.isSafeInteger(row.count));
    return overviewCard({...card,content:`<div class="overview-completion overview-rate-ring" data-overview-cell>${rateArc(moduleStore.loaded ? ratio : null)}<span>${t('完成率')}</span><b data-overview-metric="completion">${animatedNumber(moduleStore.loaded ? ratio : null,{format:'percent'})}</b></div><div class="overview-progress-total"><div class="overview-meter" role="meter" aria-label="${e(t('完成率'))}" aria-valuemin="0" aria-valuemax="100" ${moduleStore.loaded ? `aria-valuenow="${ratio*100}"` : ''}><span data-overview-fill style="width:${moduleStore.loaded ? ratio*100 : 0}%"></span></div><span>${moduleStore.loaded ? `${number(done)} / ${number(rows.length)}` : '—'}</span></div><div class="overview-participants">${icon('people')}${t('人数')} <strong data-overview-metric="participants">${animatedNumber(moduleStore.loaded && counts.length ? counts.reduce((sum,row)=>sum+row.count,0) : null)}</strong></div>`});
  };
  const recruitment=comparisonPanel('recruitment-comparison','招聘达成情况',[[dlTotal?.channelHires ?? dlTotal?.newHires,dlTotal?.demand,dlTotal?.recruitmentRate],[total?.hired,total?.demand,total?.achievement]],['在职/已入职','招聘需求'],'达成率');
  const resignations=comparisonPanel('turnover-comparison','离职人数周对比',[[dlTotal?.resignations,previousDL?.resignations],[turnoverTotal?.resignations,previousIDLTotal?.resignations]],['本周','上周']);
  for(const card of cards) {
    if(['dl-turnover','idl-turnover'].includes(card.key)) {
      const row=card.key==='dl-turnover'?dlTotal:turnoverTotal;
      const previous=card.key==='dl-turnover'?previousDL:previousIDLTotal;
      card.content=change(row?.resignations,previous?.resignations);
    }
  }
  return `<section class="dashboard-overview report-board" aria-labelledby="dashboard-overview-title"><div class="report-board-heading"><h2 id="dashboard-overview-title">${icon('calendar3')}<span data-no-translate>${reportImageTitle(report)}</span></h2>${renderWeekPicker(report)}</div><div class="module-grid dashboard-overview-grid">${cards.map(progressCard).join('')}${recruitment}${resignations}${renderCompletedActivities({week:report.start,asOf,reportMode:true})}</div></section>`;
}

function renderReportToolbar(report,refreshing) {
  const busy=reportImageBusy();
  const downloadLabel=t(busy ? '正在生成图片…' : '下载报告图片');
  const captureLabel=t(capture ? '退出截图模式' : '报告截图模式');
  return `<div class="weekly-report-toolbar">
    <div>
      ${capture ? `<button class="btn btn-primary" data-report-download data-report-week-start="${report.start}" title="${downloadLabel}" aria-label="${downloadLabel}" aria-busy="${busy}" ${refreshing || !moduleStore.loaded || busy ? 'disabled' : ''}>${icon(busy ? 'arrow-repeat' : 'download')}</button>` : `<button class="btn btn-light" data-report-refresh ${refreshing ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button>`}
      <button class="btn ${capture ? 'btn-light' : 'btn-primary'}" data-report-capture aria-pressed="${capture}" title="${captureLabel}" aria-label="${captureLabel}">${icon(capture ? 'x-lg' : 'camera')}${capture ? '' : captureLabel}</button>
    </div>
    ${capture && imageMessage ? `<span class="report-image-message" role="status">${t(imageMessage)}</span>` : ''}
  </div>`;
}

export function renderDashboard(sync, {asOf = today()} = {}) {
  const report = dashboardReport(sync, moduleStore.entries, getTasks(), {week:selectedWeek,asOf});
  report.weeks=[...new Set([...report.weeks,...Array.from({length:12},(_,index)=>dateOffset(-7*index,report.start)),...(relationsSummaryStore.data?.weeks || []).map(row=>row.start)])].sort().reverse();
  const refreshing = ['dl','idl'].some(module=>sync.get(module).status === 'loading') || ['loading','saving'].includes(moduleStore.status);
  const activityStatus = moduleStore.error ? '同步失败' : ['loading','saving'].includes(moduleStore.status) ? '正在加载…' : moduleStore.loaded ? '已加载活动' : '正在加载…';
  return heading('工作总览','',`<button data-action="settings" class="icon-button" title="${t('连接设置')}" aria-label="${t('连接设置')}">${icon('plug')}</button>`) + renderOverview(report,sync,asOf) + renderReportToolbar(report,refreshing) + `
    <article class="weekly-report" id="weekly-report">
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
    try { await Promise.allSettled([sync.refreshAll(),moduleStore.load({refresh:true}),relationsSummaryStore.load({refresh:true}),turnoverImportStore.load({refresh:true})]); }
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
