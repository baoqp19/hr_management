import { fetchWeeklyIDL } from './api.js';
import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, filterBar, chartPanel, mappingNotice, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent, escapeHtml as e, empty } from './utils.js';
import { groupSnapshots, sourceSummary } from './recruitment-data.js';
import { chart, barSet, lineSet, colors } from './charts.js';
import { t, localize } from './i18n.js';
import { valueLabels } from './chart-value-labels.js';
import { renderStaffing } from './staffing-ui.js';
import {renderIDLTurnover,mountIDLTurnoverChart} from './idl-turnover.js';
export function renderIDL(sync) {
  const context = recruitmentContext('idl', sync);
  const { summary } = context;
  if (sync.get('idl').data?.layout === 'idl-detail') return renderIDLDetails(sync, context);
  return recruitmentHeading('idl', sync, {compact:true}) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid six-kpi">${[
    ['编制', 'budget', 'diagram-3', ''], ['在职', 'active', 'people', 'green'], ['招聘需求', 'demand', 'person-plus', 'orange'], ['已招聘', 'hired', 'person-check', 'green'], ['待招聘', 'pending', 'hourglass-split', 'purple'], ['达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: '源表提供 · 无推算' })).join('')}</div>${sync.mode === "live" ? '<div data-weekly-idl aria-live="polite">…</div>' : renderIDLChannels(context.records)}${idlRecruitmentChart()}${renderIDLTurnover(sync)}${renderStaffing()}`;
}
function renderIDLDetails(sync, context) {
  const { summary } = context;
  return recruitmentHeading('idl', sync, {compact:true}) + filterBar('idl', sync) + mappingNotice('idl', sync) + `<div class="kpi-grid idl-summary-grid">${[
    ['招募需求', 'demand', 'person-plus', 'orange'], ['流程中', 'processing', 'hourglass-split', 'purple'], ['已入职', 'hired', 'person-check', 'green'], ['待招募', 'pending', 'people', ''], ['招募达成率', 'achievement', 'bullseye', ''],
  ].map(([label, field, icon, color]) => {
    const card = kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: field === 'achievement' ? percent(summary?.[field]) : number(summary?.[field]), icon, color, meta: field === 'pending' ? '点击查看在招岗位' : context.cumulative ? '按需求开始日期累计' : '源表提供 · 无推算' });
    return field === 'pending' ? card.replace('class="kpi-card ', 'class="kpi-card idl-pending-card ').replace('</article>', `<button type="button" class="idl-pending-trigger" data-idl-open-positions aria-haspopup="dialog" aria-controls="idl-positions-dialog" aria-label="${t('查看待招募岗位')}"></button></article>`) : card;
  }).join('')}</div>${sync.mode === "live" ? '<div data-weekly-idl aria-live="polite">…</div>' : renderIDLChannels(context.records)}${idlRecruitmentChart()}${renderIDLTurnover(sync)}${renderStaffing()}`;
}
export function openIDLPositions(records = []) {
  return records.filter(row => row.isDetail && !row.isTotal && !row.isSubtotal && typeof row.position === 'string' && row.position.trim() && typeof row.pending === 'number' && Number.isFinite(row.pending) && row.pending > 0);
}
export function renderIDLPositions(records = []) {
  const positions = openIDLPositions(records);
  return `<p class="idl-positions-count">${t('{count} 项招聘需求', { count: number(positions.length) })}</p>${positions.length ? `<div class="table-responsive"><table class="table idl-positions-table"><thead><tr><th>BU</th><th>${t('部门')}</th><th>${t('岗位')}</th><th>${t('职级')}</th><th>${t('待招募')}</th></tr></thead><tbody>${positions.map(row => `<tr><td data-source-content>${e(row.group)}</td><td data-source-content>${e(row.department || '—')}</td><td data-source-content>${e(row.position)}</td><td data-source-content>${e(row.grade || '—')}</td><td>${number(row.pending)}</td></tr>`).join('')}</tbody></table></div>` : empty('当前筛选下暂无待招募岗位')}`;
}
export function closeIDLPositions() {
  const dialog = document.querySelector('#idl-positions-dialog');
  if (dialog?.open) dialog.close();
  dialog?.remove();
}
export function bindIDLRecruitment(sync, root = document) {
  const weekly = root.querySelector("[data-weekly-idl]");
  if (weekly) mountWeeklyIDL(weekly, sync.get("idl").lastSuccess);
  let dialog = document.querySelector('#idl-positions-dialog');
  const update = () => {
    const context = recruitmentContext('idl', sync);
    dialog.querySelector('#idl-positions-title').textContent = t('待招募岗位');
    dialog.querySelector('[data-idl-positions-body]').innerHTML = (context.cutoff ? `<p class="idl-positions-period">${t('截至 {date}', { date: context.cutoff })} · ${t('已入职、待招募为当前值')}</p>` : '') + renderIDLPositions(context.records);
    dialog.querySelector('[data-idl-positions-close]').setAttribute('aria-label', t('关闭'));
    localize(dialog);
  };
  if (dialog?.open) update();
  root.querySelector('[data-idl-open-positions]')?.addEventListener('click', () => {
    if (!dialog?.isConnected) {
      dialog = document.createElement('dialog');
      dialog.id = 'idl-positions-dialog';
      dialog.className = 'staffing-modal idl-positions-dialog';
      dialog.setAttribute('aria-labelledby', 'idl-positions-title');
      dialog.innerHTML = `<div class="staffing-editor-heading"><h2 id="idl-positions-title"></h2><button type="button" class="btn-close" data-idl-positions-close autofocus></button></div><div class="idl-positions-body" data-idl-positions-body></div>`;
      dialog.querySelector('[data-idl-positions-close]').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => document.querySelector('[data-idl-open-positions]')?.focus());
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
      document.body.append(dialog);
    }
    update();
    dialog.showModal();
  });
}
export function renderIDLChannels(records = [], weeks = []) {
  const groups = groupSnapshots(records);
  const total = sourceSummary(records);
  const rows = weeks.length ? records : [...groups, ...(total?.isTotal ? [total] : [])];
  const selector = weeks.length ? `<select class="form-select form-select-sm w-auto" aria-label="${t("每周实际入职")}">${weeks.map(({label},i) => `<option value="${i}" ${label === selectedWeek ? "selected" : ""}>${e(label)}</option>`).join("")}</select>` : "";
  const channels = [['directHires', '直招'], ['dispatchHires', '派遣'], ['laborHires', '劳务']];
  return `<section class="panel idl-channels-panel"><div class="panel-head"><h2>${t(weeks.length ? '每周实际入职' : '招聘渠道')}</h2>${selector}</div><div class="table-responsive"><table class="table"><thead><tr><th>${t('项目')}</th>${weeks.length ? `<th>${t('周需求')}</th>` : ''}<th>${t('已招聘')}</th>${channels.map(([, label]) => `<th>${t(label)}</th><th>${t('占比')}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(row => `<tr class="${row.isTotal ? 'summary-row' : ''}"><td data-source-content>${e(row.group)}</td>${weeks.length ? `<td>${number(row.demand)}</td>` : ''}<td>${number(row.hired)}</td>${channels.map(([field]) => {
    const value = row[field];
    const valid = typeof value === 'number' && Number.isFinite(value) && value >= 0;
    const ratio = valid && typeof row.hired === 'number' && row.hired > 0 ? value / row.hired : null;
    return `<td>${number(valid ? value : null)}</td><td>${percent(ratio)}</td>`;
  }).join('')}</tr>`).join('') : `<tr><td colspan="8">${t('暂无数据')}</td></tr>`}</tbody></table></div><p class="data-caption">${weeks.length ? t('周需求取当周最后一个有记录的值。') : ""} ${t('渠道占比 = 该渠道已招聘人数 ÷ 本项目已招聘总人数；合计按总人数计算。缺失数据或总人数为零时，占比显示为“—”。')}</p></section>`;
}
function idlRecruitmentChart() {
  const legend = '<div class="chart-legend"><span><b class="legend-dot"></b>招募需求</span><span><b class="legend-dot green"></b>已入职</span><span><b class="legend-line target"></b>招募达成率</span></div>';
  return `<div class="recruitment-chart-grid idl-chart-grid">${chartPanel('idl-headcount', 'IDL招募达成率', 'BU1 · BU3 · 周边', legend)}</div>`;
}
export function mountIDLCharts(sync, { enteredAt } = {}) {
  const { records } = recruitmentContext('idl', sync);
  const groups = groupSnapshots(records);
  chart('idl-headcount', 'bar', groups.map(row => row.group), [
    { ...barSet('招募需求', groups.map(row => row.demand)), maxBarThickness: 48, order: 1 },
    { ...barSet('已入职', groups.map(row => row.hired), colors.green), maxBarThickness: 48, order: 1 },
    {
      ...lineSet('招募达成率', groups.map(row => row.achievement == null ? null : row.achievement * 100), colors.target),
      type: 'line', yAxisID: 'achievement', order: 0, fill: false,
      cubicInterpolationMode: 'monotone', pointRadius: 4, pointHoverRadius: 6,
      pointBackgroundColor: colors.surface, pointBorderWidth: 2, borderWidth: 3,
    },
  ], {
    inlinePlugins: [valueLabels],
    layout: { padding: { top: 24 } },
    animation: pageChartAnimation(enteredAt),
    interaction: { mode: 'index', intersect: false },
    scales: {
      y: { beginAtZero: true, title: { display: true, text: t('人数') }, ticks: { precision: 0 }, grid: { color: colors.grid }, border: { display: false } },
      achievement: {
        type: 'linear', position: 'right', beginAtZero: true, suggestedMax: 100,
        title: { display: true, text: t('招募达成率'), color: colors.text },
        ticks: { color: colors.text, callback: value => `${number(value)}%` },
        grid: { drawOnChartArea: false }, border: { display: false },
      },
    },
    plugins: {
      tooltip: {
        backgroundColor: colors.text, padding: 11, cornerRadius: 6,
        callbacks: { label: context => `${context.dataset.label}: ${number(context.parsed.y)}${context.dataset.yAxisID === 'achievement' ? '%' : ''}` },
      },
    },
  });
  chartEmpty('idl-headcount', groups.some(row => ['demand', 'hired', 'achievement'].some(field => row[field] != null)));
  mountIDLTurnoverChart(sync,{enteredAt});
}

let selectedWeek;
let weeklyRequest;
let weeklyStamp;
async function mountWeeklyIDL(panel, stamp) {
  if (!weeklyRequest || weeklyStamp !== stamp) {
    weeklyStamp = stamp;
    weeklyRequest = fetchWeeklyIDL();
  }
  try {
    const { weeks } = await weeklyRequest;
    if (!weeks?.length) throw Error('Empty report');
    const draw = week => {
      selectedWeek = week.label;
      panel.innerHTML = renderIDLChannels(week.records, weeks);
      panel.querySelector('select').onchange = event => draw(weeks[event.target.value]);
    };
    draw(weeks.find(week => week.label === selectedWeek) || weeks.at(-1));
  } catch {
    weeklyRequest = null;
    panel.innerHTML = empty(t('无法读取周报'));
  }
}
