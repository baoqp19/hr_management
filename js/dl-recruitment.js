import { pageChartAnimation } from './page-motion.js';
import { recruitmentContext, recruitmentHeading, recruitmentFilters, filterBar, chartPanel, recruitmentTable, mappingNotice, legend, chartEmpty } from './recruitment-ui.js';
import { kpi, number, percent, dateLabel, escapeHtml as e, icon, iconBadge } from './utils.js';
import { dlWeeklyReport, dlWeek } from './dl-weekly-data.js';
import { t } from './i18n.js';
import { groupSnapshots, timeSeries } from './recruitment-data.js';
import { chart, barSet, lineSet, plotColors as colors } from './charts.js';
import { valueLabels } from './chart-value-labels.js';

const dlChartOptions = animation => ({
  animation,
  inlinePlugins: [valueLabels],
  layout: { padding: { top: 24, left: 8, right: 8 } },
});
export function renderDL(sync) {
  if (sync.get('dl').data?.layout === 'dl-weekly') return renderDLWeekly(sync);
  const { records, summary } = recruitmentContext('dl', sync);
  return recruitmentHeading('dl', sync, {compact:true}) + filterBar('dl', sync) + mappingNotice('dl', sync) + `<div class="kpi-grid summary-cards">${[
    ['编制', 'budget', 'diagram-3-fill', 'blue'], ['在职', 'active', 'people-fill', 'green'], ['本周招聘需求', 'demand', 'person-plus-fill', 'orange'], ['每日新招聘人数', 'newHires', 'person-check-fill', 'blue'],
  ].map(([label, field, icon, color]) => kpi({ label, countValue: summary?.[field], countFormat: field === 'achievement' ? 'percent' : 'number', value: number(summary?.[field]), unit: '人', icon, color, meta:null })).join('')}</div><div class="recruitment-chart-grid">${chartPanel('dl-headcount', '编制与在职对比', '最新日期 · 按部门', legend('编制', '在职'))}${chartPanel('dl-daily', '每日新招聘人数', '每日数据 · 按源表日期展示')}${chartPanel('dl-weekly', '每周招聘需求', '每周数据 · 不根据在职人数推算')}</div>${recruitmentTable(records, ['budget', 'active', 'demand', 'newHires'])}`;
}
export function mountDLCharts(sync, { enteredAt } = {}) {
  if (sync.get('dl').data?.layout === 'dl-weekly') return mountDLWeeklyCharts(sync, { enteredAt });
  const animation = pageChartAnimation(enteredAt);
  const { records } = recruitmentContext('dl', sync);
  const groups = groupSnapshots(records);
  const daily = timeSeries(records, 'daily', 'newHires', { snapshotFallback: true });
  const weekly = timeSeries(records, 'weekly', 'demand');
  chart('dl-headcount', 'bar', groups.map(row => row.group), [barSet('编制', groups.map(row => row.budget)), barSet('在职', groups.map(row => row.active), colors.green)], dlChartOptions(animation));
  chart('dl-daily', 'line', daily.labels, [lineSet('新招聘人数', daily.values, colors.green)], dlChartOptions(animation));
  chart('dl-weekly', 'bar', weekly.labels, [barSet('招聘需求', weekly.values, colors.blue)], dlChartOptions(animation));
  chartEmpty('dl-headcount', groups.some(row => row.budget != null || row.active != null));
  chartEmpty('dl-daily', daily.values.some(value => value !== null));
  chartEmpty('dl-weekly', weekly.values.some(value => value !== null));
}

const weeklyContext = sync => dlWeeklyReport(sync.get('dl').data?.records, recruitmentFilters('dl'));
const periodLabel = (start, end) => `${dateLabel(start)} – ${dateLabel(end)}`;

function renderDLWeekly(sync) {
  const report = weeklyContext(sync);
  const filter = recruitmentFilters('dl');

  const latest = report.snapshotDate ? dateLabel(report.snapshotDate) : t('暂无数据');
  const cards = filter.group ? report.groups : [...report.groups, report.total];
  const controls = `<div class="idl-month-filter" role="group" aria-label="${t('筛选')}">
      <details class="idl-filter-control" name="dl-filters"><summary class="idl-filter-icon ${filter.week ? 'is-active' : ''}" title="${t('报告周')}" aria-label="${t('报告周')}">${icon('calendar-week')}</summary>
        <div class="idl-filter-popover"><label>${t('报告周')}<select class="form-select" data-recruit-filter="week" aria-label="${t('报告周')}">${[...new Set([report.start, ...report.weeks])].sort().reverse().map(start => `<option value="${e(start)}" ${start === report.start ? 'selected' : ''}>${periodLabel(start, dlWeek(start).end)}</option>`).join('')}</select></label></div>
      </details>
      <details class="idl-filter-control" name="dl-filters"><summary class="idl-filter-icon ${filter.group ? 'is-active' : ''}" title="${t('部门')}" aria-label="${t('部门')}">${icon('people')}</summary>
        <div class="idl-filter-popover"><label>${t('部门')}<select class="form-select" data-recruit-filter="group" aria-label="${t('部门')}"><option value="">${t('全部部门')}</option>${report.departments.map(bu => `<option data-source-content value="${e(bu)}" ${filter.group === bu ? 'selected' : ''}>${e(bu)}</option>`).join('')}</select></label></div>
      </details>
      <button type="button" class="idl-filter-icon" id="reset-recruit-filters" title="${t('重置筛选')}" aria-label="${t('重置筛选')}">${icon('arrow-counterclockwise')}</button>
    </div>`;
  return recruitmentHeading('dl', sync, {compact:true, controls})
    + staffingOverview(report, cards, latest)
    + `<div class="dl-flows">${chartPanel('dl-weekly-flows', '本周入职与离职', '周六至周五 · 每日数据', legend('入职', '离职', 'green', 'coral'))}</div>`
    + dlDailyTable(sync.get('dl').data.detail, report, filter.group);
}

function dlDailyTable(detail, report, group) {
  const columns = (detail?.columns || []).map((column,index)=>({...column,index}))
    .filter(({date})=>date >= report.start && date <= report.end);
  const blocks = (detail?.blocks || []).filter(block=>!group || block.group === group);
  const week = columns.find(column=>column.week)?.week;
  const header = columns.map(({date,day}) =>
    `<th scope="col"><time datetime="${e(date)}">${dateLabel(date)}</time><small>${e(day)}</small></th>`).join('');
  const body = blocks.map(block => {
    const rows = block.rows.map(({metric,channel,values},index) => {
      const department = index ? '' : `<th scope="rowgroup" rowspan="${block.rows.length}" class="dl-department" data-source-content>${e(block.total?t(block.group):block.group)}</th>`;
      const label = channel ? `${t(metric)} · ${t(channel)}` : t(metric);
      const cells = columns.map(column => `<td>${e(values[column.index])}</td>`).join('');
      return `<tr${metric==='总实际入职'?' class="dl-arrivals"':''}>${department}<th scope="row">${e(label)}</th>${cells}</tr>`;
    }).join('');
    const groupClass = block.total ? 'dl-source-total' : /^S\s*项目$/i.test(block.group) ? 'dl-project-s' : '';
    return `<tbody class="${groupClass}">${rows}</tbody>`;
  }).join('');
  return `<section class="panel recruitment-data-panel">
    <div class="panel-head"><h2>${iconBadge('table')}${t('每日人力明细')}</h2>
      <span class="recruitment-source-badge">${week?e(week)+' · ':''}${periodLabel(report.start,report.end)}</span>
    </div>
    ${columns.length && blocks.length ? `<div class="table-responsive recruitment-detail-scroll">
      <table class="table dl-daily-table"><caption class="visually-hidden">${t('每日人力明细')}</caption>
        <thead><tr><th scope="col">${t('部门')}</th><th scope="col">${t('指标')}</th>${header}</tr></thead>
        ${body}
      </table></div>` : `<p class="empty-state">${t('暂无数据')}</p>`}
  </section>`;
}

function mountDLWeeklyCharts(sync, { enteredAt } = {}) {
  const report = weeklyContext(sync);
  const animation = pageChartAnimation(enteredAt);
  const plot = document.querySelector('.dl-plot');
  if (plot && typeof ResizeObserver !== 'undefined') {
    const rows = recruitmentFilters('dl').group ? report.groups : [...report.groups, report.total];
    let lastWidth;
    const plotObserver = new ResizeObserver(([entry], observer) => {
      if (!plot.isConnected) return observer.disconnect();
      const width = Math.floor(entry.contentRect.width);
      if (!width || width === lastWidth) return;
      lastWidth = width;
      plot.innerHTML = comparisonChart(rows, width);
    });
    plotObserver.observe(plot);
  }
  chart('dl-weekly-flows', 'line', report.dates.map(dateLabel), [lineSet('入职', report.newHires, colors.green), lineSet('离职', report.resignations, colors.red)], dlChartOptions(animation));
  chartEmpty('dl-weekly-flows', [...report.newHires, ...report.resignations].some(value => value !== null));
}

function comparisonChart(rows, available = 960) {
  // Keep SVG labels at the same rendered size as the IDL Chart.js labels.
  const pixels = Math.max(available, rows.length * 68 + 108);
  const height = Math.max(260, Math.min(440, pixels * 260 / 960));
  const scale = height / 260;
  const width = pixels / scale;
  const plot = width - 108;
  const step = plot / Math.max(1,rows.length);
  const maxCount = Math.max(1,...rows.flatMap(row => [row.active,row.budget]));
  const magnitude = 10 ** Math.floor(Math.log10(maxCount / 6));
  const tick = Math.ceil(maxCount / (6 * magnitude)) * magnitude;
  const rateMax = Math.max(120,...rows.map(row => Math.ceil(100 * row.achievement / 30)*30));
  const x = i => 54 + (i+.5)*step;
  const y = row => 224 - 196 * row.achievement * 100 / rateMax;
  const axes = Array.from({length:7},(_,i) => {
    const top = 224 - i*196/6;
    return `<line x1="54" x2="${width-54}" y1="${top}" y2="${top}" stroke="${colors.grid}" stroke-dasharray="8 6"/><text x="46" y="${top+5}" text-anchor="end">${number(i*tick)}</text>
      <text x="${width-46}" y="${top+5}">${number(i*rateMax/6)}%</text>`;
  }).join('');
  const bars = rows.map((row,i) => {
    const label = row.isTotal ? t('合计') : e(row.group);
    const slot = Math.min(100, step * (step < 100 ? .5 : .37));
    const barWidth = slot * .72;
    return `<g data-dl-group="${e(row.group)}" transform="translate(${x(i)},0)" text-anchor="middle">
      <text y="249"${row.isTotal ? '' : ' data-source-content'}>${label}</text>
      ${['budget','active'].map((key,j) => {
        const height = 196*(row[key]??0)/(tick*6);
        const center = (j - .5) * slot;
        const fill = j ? colors.green : colors.blue;
        return `<rect x="${center - barWidth / 2}" y="${224-height}" width="${barWidth}" height="${height}" rx="2" fill="${fill}" fill-opacity=".34"/>
          <path d="M${center - barWidth / 2} ${224-height} h${barWidth} v${Math.min(4,height)} h-${barWidth}Z" fill="${fill}"/>
          <text data-dl-metric="${key}" x="${center}" y="${height>38?229-height/2:215-height}" class="dl-bar-label">${number(row[key])}</text>`;
      }).join('')}
      <text class="dl-pct" y="${row.achievement==null?14:y(row)-14}">${percent(row.achievement)}</text>
    </g>`;
  }).join('');
  const line = rows.map((row,i) => row.achievement==null ? '' : `
    ${rows[i-1]?.achievement!=null ? `<line x1="${x(i-1)}" y1="${y(rows[i-1])}" x2="${x(i)}" y2="${y(row)}" stroke="${colors.target}" stroke-width="2.6"/>` : ''}
    <circle cx="${x(i)}" cy="${y(row)}" r="6" fill="${colors.target}"/>`).join('');
  return `<svg viewBox="0 0 ${width} 260" style="min-width:${pixels}px;--axis-size:${15/scale}px;--value-size:${(pixels < 600 ? 13 : 14)/scale}px" role="img" aria-label="${t('DL 满编情况')}">

    <path d="M54 28 V224 H${width-54} V28" stroke="${colors.grid}" fill="none"/>
    <text x="0" y="14">${t('人数')}</text>${axes}${bars}${line}
  </svg>`;
}

function channelBreakdown(channels) {
  return `<div class="dl-hire-channels">${channels.map(({label,count,share}) =>
      `<div><span>${t(label)}</span><b>${number(count)} <small>${count==null?'':t('人')}</small></b><small>(${percent(share)})</small></div>`
    ).join('')}</div>`;
}

function staffingOverview({summary,channels}, cards, latest) {
  const stats = [['周需求','people-fill','demand','blue'],['在职','person-check-fill','active','green'],['本周入职','person-plus-fill','channelHires','orange'],['整体达成率','bullseye','recruitmentRate','rate']];
  return `<section class="dl-board" aria-label="${t('每周人力概览')}">
    <div class="dl-totals summary-cards">${stats.map(([label,symbol,key,color]) => `<article class="kpi-card kpi-${color}">
      <div class="dl-stat"><div class="kpi-top"><span>${t(label)}</span><span class="kpi-icon">${icon(symbol)}</span></div>
      <b class="kpi-value">${key==='recruitmentRate'?percent(summary[key]):number(summary[key])+' <small>'+t('人')+'</small>'}</b></div>
      ${key==='channelHires'?channelBreakdown(channels):''}
      ${key==='recruitmentRate'?`<div class="dl-meter"><i style="width:${Math.min(100,100*(summary.recruitmentRate??0))}%"></i></div>`:''}
    </article>`).join('')}</div>
    <div class="dl-comparison">
      <article><div class="dl-title"><h2>${icon('bar-chart-line-fill')}${t('DL 满编情况')}</h2>
        <div class="dl-legend"><span>${t('编制')}</span><span>${t('在职')}</span><span>${t('满编率')}</span></div></div>
        <div class="dl-plot">${comparisonChart(cards)}</div>
      </article>
    </div>
    <div class="dl-info"><span>${t('在职数据截至')} ${latest}</span>
      ${[['本周入职','newHires'],['本周离职','resignations']].map(([label,key])=>`<span>${t(label)} ${number(summary[key==='newHires'?'channelHires':key])} · ${t('已录入 {days}/7 天',{days:summary[key+'Days']})}</span>`).join('')}
    </div>
    <p class="data-caption">${t('满编率')} = ${t('在职')} ÷ ${t('编制')} × 100% · ${t('招聘达成率 = 本周直招和劳务实际入职人数 ÷ 全周招聘需求 × 100%。')}</p>
  </section>`;
}
