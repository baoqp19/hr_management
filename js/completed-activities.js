import { moduleStore } from './module-store.js';
import {projectCards} from './projects.js';
import { relationSection } from './module-model.js';
import { dlWeek } from './dl-weekly-data.js';
import { today, dateOffset, dateLabel, number, icon, iconBadge, escapeHtml as e } from './utils.js';
import { t } from './i18n.js';

let selectedWeek = '';
let selectedArea = '';
const areas = {training:'培训', relations:'劳动关系'};
const validDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function completedActivities(entries, {asOf=today(), week='', area=''} = {}) {
  const eligible = entries.filter(entry => entry.status === '已完成'
    && (entry.module === 'training' || (entry.module === 'relations' && relationSection(entry) === 'activities')));
  // For old relation activities the event date is the recorded day the activity took place.
  // Training plan dates and record update timestamps are never treated as completion dates.
  const dated = eligible.map(entry => ({...entry, completedOn:entry.completionDate || (entry.module === 'relations' ? entry.date : null)}));
  const current = dlWeek(asOf);
  const period = dlWeek(week || asOf);
  // In-progress training has no event date. Show its current state only in the
  // current reporting period (Saturday reports the week that just closed),
  // never project it into a historical week or invent a completion date.
  const saturday = new Date(`${asOf}T12:00:00Z`).getUTCDay() === 6;
  const reportingWeek = dlWeek(saturday ? dateOffset(-1,asOf) : asOf);
  const ongoing = period.start === reportingWeek.start
    ? entries.filter(entry=>entry.module === 'training' && entry.status === '进行中').map(entry=>({...entry,completedOn:null})) : [];
  const inWeek = [...dated.filter(entry => validDate(entry.completedOn) && entry.completedOn >= period.start && entry.completedOn <= period.end && entry.completedOn <= asOf),...ongoing]
    .sort((a,b) => (b.completedOn || '').localeCompare(a.completedOn || '') || a.module.localeCompare(b.module) || a.id.localeCompare(b.id));
  return {
    ...period, current,
    weeks:[...new Set([period.start,current.start,...dated.filter(entry=>validDate(entry.completedOn) && entry.completedOn <= asOf).map(entry=>dlWeek(entry.completedOn).start)])].sort().reverse(),
    counts:{all:inWeek.length, training:inWeek.filter(entry=>entry.module === 'training').length, relations:inWeek.filter(entry=>entry.module === 'relations').length},
    rows:area ? inWeek.filter(entry=>entry.module === area) : inWeek,
    missingDates:dated.filter(entry=>!validDate(entry.completedOn)),
  };
}

function activityPhotos(entry) {
  return entry.photos?.length ? `<div class="completed-activity-photos">${entry.photos.map(photo=>`<button type="button" data-activity-photo="${e(photo.id)}" data-activity-entry="${e(entry.id)}" aria-label="${e(t('查看 {title} 的活动照片',{title:entry.title}))}"><img src="${e(photo.dataUrl)}" alt="${e(photo.name)}" loading="lazy"></button>`).join('')}</div>` : `<span class="text-secondary">${t('暂无照片')}</span>`;
}

export function activityCards(rows,emptyLabel) {
  return rows.length ? `<div class="completed-activity-grid">${rows.map(entry=>`<article class="completed-activity-card" data-completed-entry="${e(entry.id)}"><div class="completed-activity-heading"><span class="tag ${entry.module === 'training' ? 'purple' : 'blue'}">${t(areas[entry.module])}</span><h3 data-user-content><a href="#${entry.module}">${e(entry.title)}</a></h3></div><div class="completed-activity-meta"><span data-user-content>${e(entry.owner)}</span><span>${dateLabel(entry.completedOn)}</span><span class="tag ${entry.status === '已完成' ? 'green' : 'orange'}">${t(entry.status)}</span></div><div class="activity-participants">${icon("people")}${t("人数")} <strong>${number(entry.count)}</strong></div>${activityPhotos(entry)}</article>`).join('')}</div>` : `<p class="text-center py-5 text-secondary" role="status">${t(emptyLabel)}</p>`;
}

export function renderCompletedActivities({week = selectedWeek, asOf = today(), reportMode = false, reportArea = ''} = {}) {
  const report = completedActivities(reportMode && reportArea ? moduleStore.rows(reportArea) : moduleStore.entries,{week,asOf,area:reportMode ? '' : selectedArea});
  const busy = ['loading','saving'].includes(moduleStore.status);
  const failed = moduleStore.status === 'error';
  const emptyLabel = failed && !moduleStore.loaded ? '无法加载活动，请刷新重试。' : !moduleStore.loaded ? '正在加载…' : '本周暂无符合条件的活动。';
  if (reportMode && moduleStore.loaded && !report.rows.length && moduleStore.rows('projects').length) {
    return `<section class="panel completed-activities-panel project-report-panel"><div class="panel-head"><h2>${iconBadge('kanban','purple')}${t('专案')}</h2></div>${projectCards()}</section>`;
  }
  return `<section class="panel completed-activities-panel" aria-labelledby="completed-activities-title"><div class="panel-head"><div><h2 id="completed-activities-title">${iconBadge('calendar-check','purple')}${t('本周活动')}</h2></div>${reportMode ? '' : `<div class="completed-activities-controls"><label>${t('报告周')}<select class="form-select" data-completed-week aria-label="${t('活动报告周')}">${report.weeks.map(start=>`<option value="${start}" ${start === report.start ? 'selected' : ''}>${dateLabel(start)} – ${dateLabel(dlWeek(start).end)}</option>`).join('')}</select></label><button class="btn btn-light" data-completed-refresh ${busy ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button></div>`}</div>
    ${reportMode ? '' : `<div class="tabs-bar completed-activities-tabs" role="group" aria-label="${t('活动领域筛选')}">${[['','全部活动',report.counts.all],['training','培训',report.counts.training],['relations','劳动关系',report.counts.relations]].map(([key,label,count])=>`<button type="button" class="tab-button ${selectedArea === key ? 'active' : ''}" data-completed-area="${key}" aria-pressed="${selectedArea === key}">${t(label)}<span>${moduleStore.loaded ? number(count) : '—'}</span></button>`).join('')}</div>`}
    ${failed && moduleStore.loaded ? `<p class="info-note completed-activities-notice" role="status">${t('活动同步失败，当前保留上次成功数据。')}</p>` : ''}
    ${moduleStore.loaded && report.missingDates.length ? `<p class="info-note completed-activities-notice">${t('有 {count} 项已完成活动尚未填写完成日期，请到对应模块补充。',{count:number(report.missingDates.length)})}</p>` : ''}
    ${reportMode ? activityCards(report.rows,emptyLabel)+`<div class="report-activity-count">${t('共 {count} 项活动',{count:number(report.rows.length)})}${report.rows.length>2 ? `<span class="report-activity-more"> · ${t('另有 {count} 项活动，请在工作总览查看',{count:number(report.rows.length-2)})}</span>` : ''}</div>` : `<div class="table-responsive completed-activities-scroll"><table class="table completed-activities-table"><caption class="visually-hidden">${t('本周活动')}</caption><thead><tr>${['领域','活动名称','负责人','完成日期','状态','活动照片'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${report.rows.length ? report.rows.map(entry=>`<tr data-completed-entry="${e(entry.id)}"><td><span class="tag ${entry.module === 'training' ? 'purple' : 'blue'}">${t(areas[entry.module])}</span></td><td data-user-content><a href="#${entry.module}">${e(entry.title)}</a></td><td data-user-content>${e(entry.owner)}</td><td class="date-cell">${dateLabel(entry.completedOn)}</td><td><span class="tag ${entry.status === '已完成' ? 'green' : 'orange'}">${t(entry.status)}</span></td><td>${activityPhotos(entry)}</td></tr>`).join('') : `<tr><td colspan="6" class="text-center py-5 text-secondary" role="status">${t(emptyLabel)}</td></tr>`}</tbody></table></div>`}
    <div class="table-footer completed-activities-footer"><div class="ms-auto"><a href="#training">${t('培训管理')}${icon('chevron-right')}</a><a href="#relations">${t('员工关系')}${icon('chevron-right')}</a></div></div></section>`;
}

export function bindCompletedActivities(render) {
  const root = document.querySelector('.hr-quadrants') || document.querySelector('.completed-activities-panel');
  if (!root) return;
  root.querySelector('[data-completed-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;render();});
  root.querySelectorAll('[data-completed-area]').forEach(button=>button.addEventListener('click',()=>{selectedArea=button.dataset.completedArea;render();}));
  root.querySelector('[data-completed-refresh]')?.addEventListener('click',()=>moduleStore.load({refresh:true}));
  root.querySelectorAll('[data-activity-photo]').forEach(button=>button.addEventListener('click',()=>{
    const entry = moduleStore.entries.find(entry=>entry.id === button.dataset.activityEntry);
    const photo = entry?.photos?.find(photo=>photo.id === button.dataset.activityPhoto);
    if (!photo) return;
    root.querySelector('.activity-photo-viewer')?.remove();
    const viewer = document.createElement('dialog');
    viewer.className = 'activity-photo-viewer';
    viewer.setAttribute('aria-label',t('活动照片'));
    viewer.innerHTML = `<div class="activity-photo-heading"><strong data-user-content>${e(entry.title)}</strong><button type="button" class="btn-close" aria-label="${t('关闭')}"></button></div><img src="${e(photo.dataUrl)}" alt="${e(photo.name)}"><p data-user-content>${e(photo.name)}</p>`;
    // Keep the viewer inside the panel: refresh, navigation and logout remove it with the source data.
    root.append(viewer);
    viewer.querySelector('button').addEventListener('click',()=>viewer.close());
    viewer.addEventListener('close',()=>{viewer.remove();if(button.isConnected)button.focus();});
    viewer.showModal();
  }));
}
