import {chart,barSet,lineSet,colors} from './charts.js';
import {chartPanel,chartEmpty,recruitmentFilters} from './recruitment-ui.js';
import {valueLabels} from './chart-value-labels.js';
import {pageChartAnimation} from './page-motion.js';
import {turnoverRate} from './idl-turnover-data.js';
import {t,getLocale} from './i18n.js';
import {escapeHtml as e,number,timeLabel} from './utils.js';

const rateLabel=value=>`${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(value)}%`;

function context(sync) {
  const state=sync.get('idl');
  const data=state.data?.turnover;
  const group=recruitmentFilters('idl').group;
  const rows=(data?.records || []).filter(row=>!row.isTotal && (!group || row.group===group));
  return {state,data,rows};
}

export function renderIDLTurnover(sync) {
  const {state,data}=context(sync);
  const legend=`<div class="chart-legend"><span><b class="legend-dot"></b>${t('在职')}</span><span><b class="legend-dot orange"></b>${t('离职')}</span><span><b class="legend-line red"></b>${t('离职率')}</span></div>`;
  const subtitle=data?.period ? `${t('最新数据')} · ${e(data.period)}` : t(state.status==='loading' ? '正在加载…' : '暂无离职数据');
  const failed=data?.error || ['error','stale'].includes(state.status);
  const total=data?.records?.find(row=>row.isTotal);
  const totalRate=turnoverRate(total);
  const summary=total ? `<div class="idl-turnover-summary"><span>${t('合计')}</span><span>${t('在职')} <strong>${number(total.active)}</strong></span><span>${t('离职')} <strong>${number(total.resignations)}</strong></span><span>${t('离职率')} <strong>${totalRate===null ? '—' : rateLabel(totalRate*100)}</strong></span></div>` : '';
  return `<section class="idl-turnover-section" aria-label="${t('IDL离职情况')}">
    ${failed ? `<p class="info-note" role="status">${t(data?.period ? '离职数据同步失败，保留上次成功数据。' : '暂时无法读取离职数据，请刷新重试。')}${data?.syncedAt ? ` ${timeLabel(data.syncedAt)}` : ''}</p>` : ''}
    ${data?.warnings?.length ? `<p class="info-note" role="status">${t('本期离职数据不完整，空白或无效数值显示为“—”。')}</p>` : ''}
    <div class="recruitment-chart-grid idl-chart-grid">${chartPanel('idl-turnover','IDL离职情况',subtitle,legend)}</div>
    ${summary}<p class="data-caption">${t('离职率 = 离职 ÷ (离职 + 在职) × 100%。')}</p>
  </section>`;
}

export function mountIDLTurnoverChart(sync,{enteredAt}={}) {
  const {data,rows}=context(sync);
  if (!data?.period) {chartEmpty('idl-turnover',false);return;}
  chart('idl-turnover','bar',rows.map(row=>row.group),[
    {...barSet('在职',rows.map(row=>row.active)),maxBarThickness:48,order:1},
    {...barSet('离职',rows.map(row=>row.resignations),colors.orange),maxBarThickness:48,order:1},
    {...lineSet('离职率',rows.map(row=>{const rate=turnoverRate(row);return rate===null ? null : rate*100;}),'#dc5b59'),
      type:'line',yAxisID:'achievement',order:0,fill:false,cubicInterpolationMode:'monotone',
      pointRadius:4,pointHoverRadius:6,pointBackgroundColor:'#fff',pointBorderWidth:2,borderWidth:3,valueLabel:rateLabel},
  ],{
    inlinePlugins:[valueLabels],layout:{padding:{top:24}},animation:pageChartAnimation(enteredAt),
    interaction:{mode:'index',intersect:false},
    scales:{
      y:{beginAtZero:true,title:{display:true,text:t('人数')},ticks:{precision:0},grid:{color:'#f0f3f8'},border:{display:false}},
      achievement:{type:'linear',position:'right',beginAtZero:true,title:{display:true,text:t('离职率'),color:'#dc5b59'},
        ticks:{color:'#dc5b59',callback:rateLabel},grid:{drawOnChartArea:false},border:{display:false}},
    },
    plugins:{tooltip:{backgroundColor:'#243c5b',padding:11,cornerRadius:6,
      callbacks:{label:context=>`${context.dataset.label}: ${context.dataset.yAxisID==='achievement' ? rateLabel(context.parsed.y) : number(context.parsed.y)}`}}},
  });
  chartEmpty('idl-turnover',rows.some(row=>row.active!==null || row.resignations!==null));
}
