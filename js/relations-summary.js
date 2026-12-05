import {relationsSummaryStore as store} from './relations-summary-store.js';
import {relationsWeek} from './relations-summary-model.js';
import {defaultReportWeek} from './report-period.js';
import {chart} from './charts.js';
import {t,getLocale} from './i18n.js';
import {icon,iconBadge,number,dateLabel,today,escapeHtml as e} from './utils.js';

let selectedWeek='';
const fields=[['classification','分类'],['businessTypes','业务类型'],['issueTypes','问题类型']];
const palette=['#368cf0','#24ac91','#edac30','#9173dc','#dc5b59','#3e9eac','#a07d55','#778ba8','#bc72a8','#7da64d'];
const percentage=(count,total)=>`${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(total ? count/total*100 : 0)}%`;
export function resetRelationsSummary(){selectedWeek='';}
export function currentRelationsSummary({week=selectedWeek,asOf=today()}={}) {
  return store.loaded ? relationsWeek(store.data,{week,asOf}) : null;
}
const currentPeriod=()=>currentRelationsSummary() || defaultReportWeek();
function slices(row,key) {
  const items=row?.[key] || [];
  if(key!=='classification' || !row)return items;
  return [...items,...['投诉','咨询'].filter(label=>!items.some(item=>item.label===label)).map(label=>({label,count:0}))];
}
function chartCard(row,key,title) {
  const items=slices(row,key);
  const empty=!row || !row.total;
  return `<article class="panel relations-pie-panel"><div class="panel-head"><h3>${t(title)}</h3></div>
    <div class="relations-pie-canvas">${empty ? `<p class="relations-pie-empty">${t(!store.loaded ? store.status==='error' ? '暂时无法读取咨询与投诉数据，请刷新重试。' : '正在加载…' : '本周暂无咨询或投诉记录。')}</p>` : `<canvas id="relations-pie-${key}" role="img" aria-label="${e(t(title))}"></canvas>`}</div>
    ${row ? `<ul class="relations-pie-legend">${items.map((item,index)=>`<li><span class="relations-pie-dot" style="background:${palette[index%palette.length]}" aria-hidden="true"></span><span data-source-content>${e(item.label)}</span><strong>${number(item.count)}</strong><span>${percentage(item.count,row.total)}</span></li>`).join('')}</ul>` : ''}
  </article>`;
}
export function renderRelationsSummary() {
  const row=currentRelationsSummary();
  const period=row || currentPeriod();
  const weeks=[...new Set([period.start,defaultReportWeek().start,...(store.data?.weeks || []).map(row=>row.start)])].sort().reverse();
  const typeCount=row ? row.issueTypes.filter(item=>item.label!=='未分类').length : null;
  const metrics=[['投诉',row?.complaints,'chat-square-text'],['咨询',row?.consultations,'chat-left-text'],['问题类型',typeCount,'tags']];
  return `<section class="relations-summary-section" aria-labelledby="relations-summary-title"><div class="panel-head relations-summary-heading"><h2 id="relations-summary-title">${iconBadge('pie-chart')}${t('咨询与异常处理')}</h2><div class="relations-summary-controls"><label>${t('报告周')}<select class="form-select" data-relations-week aria-label="${t('报告周')}">${weeks.map(start=>{const week=relationsWeek(null,{week:start});return `<option value="${start}" ${start===period.start ? 'selected' : ''}>${dateLabel(start)} – ${dateLabel(week.end)}</option>`;}).join('')}</select></label><button class="btn btn-light" data-relations-refresh ${store.status==='loading' ? 'disabled' : ''}>${icon('arrow-repeat')}${t('刷新数据')}</button></div></div>
    ${store.error ? `<p class="info-note" role="status">${t(store.loaded ? '咨询与投诉同步失败，保留上次成功数据。' : '暂时无法读取咨询与投诉数据，请刷新重试。')}</p>` : ''}
    ${store.data?.invalidDates ? `<p class="info-note" role="status">${t('有 {count} 条记录日期无效，未计入周统计。',{count:number(store.data.invalidDates)})}</p>` : ''}
    <div class="relations-summary-metrics">${metrics.map(([label,value,symbol])=>`<article class="panel"><span class="kpi-icon">${icon(symbol)}</span><div><strong data-relations-count="${label}">${number(value)}</strong><span>${t(label)}</span></div></article>`).join('')}</div>
    <div class="relations-pie-grid">${fields.map(([key,title])=>chartCard(row,key,title)).join('')}</div>
  </section>`;
}

const pieLabels={id:'relationsPieLabels',afterDatasetsDraw(chart){
  const {ctx,chartArea}=chart;
  if(!chartArea)return;
  const counts=chart.data.datasets[0].data;
  const total=counts.reduce((sum,value)=>sum+(value || 0),0);
  ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
  const centerX=(chartArea.left+chartArea.right)/2,centerY=(chartArea.top+chartArea.bottom)/2;
  ctx.fillStyle='#22344d';ctx.font='700 26px Segoe UI, sans-serif';ctx.fillText(number(total),centerX,centerY-8);
  ctx.fillStyle='#71839a';ctx.font='12px Segoe UI, sans-serif';ctx.fillText(t('总数'),centerX,centerY+17);
  chart.getDatasetMeta(0).data.forEach((arc,index)=>{
    if(!counts[index] || counts[index]/total<.06)return;
    const angle=(arc.startAngle+arc.endAngle)/2,radius=(arc.innerRadius+arc.outerRadius)/2;
    ctx.fillStyle='#fff';ctx.font='600 11px Segoe UI, sans-serif';
    ctx.fillText(percentage(counts[index],total),arc.x+Math.cos(angle)*radius,arc.y+Math.sin(angle)*radius);
  });ctx.restore();
}};
export function mountRelationsSummaryCharts() {
  const row=currentRelationsSummary();
  if(!row?.total)return;
  for(const [key] of fields) {
    const items=slices(row,key);
    chart(`relations-pie-${key}`,'doughnut',items.map(item=>item.label),[{data:items.map(item=>item.count),backgroundColor:palette,borderWidth:0,hoverOffset:2}],{
      cutout:'62%',inlinePlugins:[pieLabels],
      plugins:{tooltip:{callbacks:{label:context=>`${items[context.dataIndex].label}: ${number(context.parsed)} (${percentage(context.parsed,row.total)})`}}},
    });
  }
}
export function bindRelationsSummary(render) {
  document.querySelector('[data-relations-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;render();});
  document.querySelector('[data-relations-refresh]')?.addEventListener('click',()=>store.load({refresh:true}));
  mountRelationsSummaryCharts();
}
