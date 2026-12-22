import { recruitmentFilters } from './recruitment-ui.js';
import { idlTrend } from './idl-recruitment-data.js';
import { turnoverImportStore } from './turnover-import-store.js';
import { openTurnoverDetails } from './turnover-import-ui.js';
import { t } from './i18n.js';
import { today, number, percent, kpi, icon, escapeHtml as e } from './utils.js';

export function overviewPeriod(data) {
  const { month, group } = recruitmentFilters('idl');
  const end = month || today().slice(0,7);
  return { end, group, trend:idlTrend(data, end, group) };
}

function plot(id, title) {
  const legend = [['blue','招聘需求'],['green','已入职'],['line','达成率']];
  return `<section class="panel idl-plot">
    <header><h2>${icon('bar-chart-fill')}${t(title)}</h2>
      <div class="idl-key">${legend.map(([key,label])=>`<span><i class="${key}"></i>${t(label)}</span>`).join('')}</div>
    </header>
    <div class="idl-canvas" data-chart-box="${id}"><canvas id="${id}" role="img" aria-label="${t(title)}"></canvas></div>
  </section>`;
}

export function renderOverview({state,summary}) {
  const detailed = state.data?.layout === 'idl-detail';
  const { trend } = overviewPeriod(state.data);
  const { demand, hired, pending, processing, achievement } = summary || {};
  const valid = Number.isFinite(demand) && Number.isFinite(hired);
  const waiting = valid ? Math.max(0, demand - hired) : null;
  const share = valid && demand > 0 ? hired / demand : null;
  const previous = trend[1].achievement;
  const delta = Number.isFinite(previous) && Number.isFinite(achievement) && trend[2].demand === demand
    && trend[2].hired === hired && percent(trend[2].achievement) === percent(achievement)
    ? Math.round((achievement - previous)*1000)/10 : null;
  const change = delta === null ? '' : `<small class="idl-change ${delta < 0 ? 'down' : ''}" title="${t('较上月变化（百分点）')}">${delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : ''}${number(delta)} pp</small>`;
  const cards = [
    ['招聘需求', demand, 'people-fill','blue'],
    ['已入职', hired, 'calendar-check-fill','green'],
    ['待入职', waiting, 'person-plus-fill','orange'],
    ['本月离职', null, 'person-x-fill','red'],
    ['招聘达成率', achievement, 'bullseye','rate'],
  ].map(([title,value,symbol,color]) => {
    const rate = color === 'rate';
    let card = kpi({label:t(title),value:rate ? percent(value) : number(value),countValue:value,
      countFormat:rate ? 'percent' : 'number',icon:symbol,color,meta:null});
    if (rate) card = card.replace('</article>',change+'</article>');
    if (color === 'red') {
      card = card.replace('</article>', `<button type="button" hidden class="idl-pending-trigger" data-idl-leavers aria-haspopup="dialog" aria-label="${t('离职人员明细')}" title="${t('离职人员明细')}"></button></article>`);
    }
    if (color === 'orange' && detailed) {
      const breakdown = `<span>${t('流程中')}</span> ${number(processing)} · <span>${t('待招募')}</span> ${number(pending)}`;
      card = card.replace('class="kpi-card ', 'class="kpi-card idl-pending-card ').replace('</article>',
        `<small class="idl-breakdown">${breakdown}</small><button type="button" class="idl-pending-trigger" data-idl-open-positions aria-haspopup="dialog" aria-controls="idl-positions-dialog" aria-label="${t('查看待招募岗位')}" title="${t('点击查看在招岗位')}"></button></article>`);
    }
    return card;
  }).join('');
  return `<div class="kpi-grid idl-summary-grid summary-cards">${cards}</div>
    <div class="idl-overview">
      ${plot('idl-headcount','IDL招聘达成情况')}
      <section class="panel idl-completion"><h2>${icon('bar-chart-fill')}<span>${t('招聘完成情况')}</span> · <span>${t('总需求')}</span> ${number(demand)}</h2>
        <div class="idl-completion-body">
          <div class="idl-ring" style="--filled:${share === null ? 0 : Math.min(100,share*100)}%"><div><strong>${percent(share)}</strong>${t(percent(share) === percent(achievement) ? '达成率' : '入职占比')}</div></div>
          <div class="idl-key"><span><i class="blue"></i><b>${t('已招聘')}</b> ${number(hired)} (${percent(share)})</span>
          <span><i class="light"></i><b>${t('待招聘')}</b> ${number(waiting)} (${percent(share === null ? null : Math.max(0,1-share))})</span></div>
        </div>
      </section>
    </div>`;
}

let request = 0;
export async function updateLeavers() {
  const target = globalThis.document?.querySelector('.idl-summary-grid .kpi-red .kpi-value');
  if (!target) return;
  const version = ++request;
  const trigger = document.querySelector('[data-idl-leavers]');
  if (trigger) {
    trigger.hidden = true;
    trigger.onclick = null;
  }
  const {month, group} = recruitmentFilters('idl');
  target.textContent = '—';
  try {
    const data = await turnoverImportStore.month(month || today().slice(0,7));
    if (version !== request || !data) return;
    const row = data.records.find(item => group ? item.group === group : item.isTotal);
    target.textContent = number(row?.resignations);
    if (trigger && Number.isFinite(row?.resignations)) {
      trigger.onclick = () => openTurnoverDetails(data.start, group, data, { compact:true });
      trigger.hidden = false;
    }
    target.title = t('离职数据覆盖 {days} 天',{days:data.coveredDays});
  } catch { /* Unavailable reports must not appear as zero departures. */ }
}
turnoverImportStore.addEventListener('change',updateLeavers);
