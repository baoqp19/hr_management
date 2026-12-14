import {relationsSummaryStore as store} from './relations-summary-store.js';
import {relationsWeek} from './relations-summary-model.js';
import {defaultReportWeek} from './report-period.js';
import {renderCasesPanel,bindCasesPanel,resetCasesView} from './relations-cases-ui.js';
import {chart,colors,fontFamily,chartPalette} from './charts.js';
import {t,getLocale} from './i18n.js';
import {icon,iconBadge,number,animatedNumber,dateLabel,today,escapeHtml as e} from './utils.js';

let selectedWeek='';
const fields=[['classification','分类'],['businessTypes','业务类型'],['issueTypes','问题类型']];
const palette=chartPalette;
const percentage=(count,total)=>`${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(total ? count/total*100 : 0)}%`;
export function resetRelationsSummary(){selectedWeek='';resetCasesView();}
export function currentRelationsSummary({week=selectedWeek,asOf=today()}={}) {
  if(!store.loaded)return null;
  const row=relationsWeek(store.data,{week,asOf});
  return store.record && !row.handlingStatuses ? {...row,handlingStatuses:[]} : row;
}
const currentPeriod=()=>currentRelationsSummary() || defaultReportWeek();
function slices(row,key) {
  const items=row?.[key] || [];
  if(key==='businessTypes') {
    const grouped=new Map();
    for(const item of items) {
      const label=item.label==='未分类' ? '其他' : item.label;
      grouped.set(label,(grouped.get(label) || 0)+item.count);
    }
    return [...grouped].map(([label,count])=>({label,count}));
  }
  if(key!=='classification' || !row)return items;
  return [...items,...['投诉','咨询'].filter(label=>!items.some(item=>item.label===label)).map(label=>({label,count:0}))];
}
function pieCanvas(row,key,title) {
  return `<div class="relations-pie-canvas">${!row?.total ? `<p class="relations-pie-empty">${t(!store.loaded ? store.status==='error' ? '暂时无法读取咨询与投诉数据，请刷新重试。' : '正在加载…' : '本周暂无咨询或投诉记录。')}</p>` : `<canvas id="${key}" role="img" aria-label="${e(t(title))}"></canvas>`}</div>`;
}
function pieLegend(row,key) {
  return row ? `<ul class="relations-pie-legend">${slices(row,key).map((item,index)=>`<li><span class="relations-pie-dot" style="background:${palette[index%palette.length]}" aria-hidden="true"></span><span data-source-content>${e(item.label)}</span><strong>${number(item.count)}</strong><span>${percentage(item.count,row.total)}</span></li>`).join('')}</ul>` : '';
}
function chartCard(row,key,title) {
  return `<article class="panel relations-pie-panel"><div class="panel-head"><h3>${t(title)}</h3></div>
    ${pieCanvas(row,`relations-pie-${key}`,title)}${pieLegend(row,key)}
  </article>`;
}
export function renderBusinessTypeSummary(row) {
  return `<section class="overview-business-types" data-business-week="${e(row?.start || '')}"><h4>${t('业务类型')}</h4><div class="overview-business-body">${pieCanvas(row,'overview-business-types','业务类型')}${pieLegend(row,'businessTypes')}</div></section>`;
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
    <div class="relations-summary-metrics">${metrics.map(([label,value,symbol])=>`<article class="panel"><span class="kpi-icon">${icon(symbol)}</span><div><strong data-relations-count="${label}">${animatedNumber(value)}</strong><span>${t(label)}</span></div></article>`).join('')}</div>
    <div class="relations-pie-grid ${row?.handlingStatuses?'relations-pie-grid-status':''}">${[...fields,...(row?.handlingStatuses?[['handlingStatuses','处理状态']]:[])].map(([key,title])=>chartCard(row,key,title)).join('')}</div>
    ${renderCasesPanel({week:period})}
  </section>`;
}

const pieLabels={id:'relationsPieLabels',afterDatasetsDraw(chart){
  const {ctx,chartArea}=chart;
  if(!chartArea)return;
  const counts=chart.data.datasets[0].data;
  const total=counts.reduce((sum,value)=>sum+(value || 0),0);
  ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
  const centerX=(chartArea.left+chartArea.right)/2,centerY=(chartArea.top+chartArea.bottom)/2;
  ctx.fillStyle=colors.text;ctx.font=`700 28px ${fontFamily}`;ctx.fillText(number(total),centerX,centerY-8);
  ctx.fillStyle=colors.muted;ctx.font=`14px ${fontFamily}`;ctx.fillText(t('总数'),centerX,centerY+17);
  chart.getDatasetMeta(0).data.forEach((arc,index)=>{
    if(!counts[index] || counts[index]/total<(chart.width<200 ? .12 : .06))return;
    const angle=(arc.startAngle+arc.endAngle)/2,radius=(arc.innerRadius+arc.outerRadius)/2;
    ctx.fillStyle=colors.text;ctx.font=`600 13px ${fontFamily}`;
    ctx.strokeStyle=colors.surface;ctx.lineWidth=3;ctx.lineJoin='round';
    const label=percentage(counts[index],total),x=arc.x+Math.cos(angle)*radius,y=arc.y+Math.sin(angle)*radius;
    ctx.strokeText(label,x,y);ctx.fillText(label,x,y);
  });ctx.restore();
}};
function mountPie(row,key,id) {
  if(!row?.total)return;
  const items=slices(row,key);
  chart(id,'doughnut',items.map(item=>item.label),[{data:items.map(item=>item.count),backgroundColor:palette,borderWidth:0,hoverOffset:2}],{
    cutout:'62%',inlinePlugins:[pieLabels],
    plugins:{tooltip:{callbacks:{label:context=>`${items[context.dataIndex].label}: ${number(context.parsed)} (${percentage(context.parsed,row.total)})`}}},
  });
}
export function mountBusinessTypeSummary(row) {
  mountPie(row,'businessTypes','overview-business-types');
}
export function mountRelationsSummaryCharts() {
  const row=currentRelationsSummary();
  for(const [key] of fields)mountPie(row,key,`relations-pie-${key}`);
  if(row?.handlingStatuses)mountPie(row,'handlingStatuses','relations-pie-handlingStatuses');
}
export function bindRelationsSummary(render) {
  document.querySelector('[data-relations-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;render();});
  document.querySelector('[data-relations-refresh]')?.addEventListener('click',()=>store.load({refresh:true}));
  bindCasesPanel(render);
  mountRelationsSummaryCharts();
}
