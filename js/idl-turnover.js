import {chart,barSet,lineSet,colors} from './charts.js';
import {chartPanel,chartEmpty,recruitmentFilters} from './recruitment-ui.js';
import {valueLabels} from './chart-value-labels.js';
import {pageChartAnimation} from './page-motion.js';
import {turnoverRate} from './idl-turnover-data.js';
import {turnoverImportStore} from './turnover-import-store.js';
import {openTurnoverImport,openTurnoverDetails,syncTurnoverDialogs,closeTurnoverDialogs} from './turnover-import-ui.js';
import {t,getLocale,localize} from './i18n.js';
import {escapeHtml as e,number,dateLabel,icon} from './utils.js';

let selectedWeek='';
const rateLabel=value=>`${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(value)}%`;
export const turnoverPeriodLabel=week=>`${dateLabel(week.start)} – ${dateLabel(week.end)}`;
export function currentTurnoverWeek(start='') {
  return (start ? turnoverImportStore.weeks.find(row=>row.start===start) : turnoverImportStore.weeks.find(row=>row.start===selectedWeek)||turnoverImportStore.weeks[0]) || null;
}
export function resetIDLTurnover(){selectedWeek='';closeTurnoverDialogs();}
function context() {
  const data=currentTurnoverWeek(),group=recruitmentFilters('idl').group;
  return {data,rows:(data?.records||[]).filter(row=>!row.isTotal&&(!group||row.group===group))};
}
const leaverButton=(count,group)=>`<button class="turnover-count" data-turnover-details="${e(group)}" aria-label="${e(t('查看 {group} 离职人员',{group:t(group||'合计')}))}">${number(count)}</button>`;
export function renderIDLTurnover() {
  const {data,rows}=context(),busy=['loading','saving'].includes(turnoverImportStore.status);
  const total=data?.records.find(row=>row.isTotal),legend=`<div class="chart-legend"><span><b class="legend-dot"></b>${t('在职')}</span><span><b class="legend-dot orange"></b>${t('离职')}</span><span><b class="legend-line purple"></b>${t('离职率')}</span></div>`;
  return `<section class="idl-turnover-section" aria-label="${t('IDL离职情况')}">
    <div class="turnover-toolbar"><label>${t('报告周')}<select class="form-select" data-turnover-week ${turnoverImportStore.weeks.length?'':'disabled'}>${turnoverImportStore.weeks.length?turnoverImportStore.weeks.map(week=>`<option value="${week.start}" ${week.id===data?.id?'selected':''}>${turnoverPeriodLabel(week)}</option>`).join(''):`<option>${t('暂无数据')}</option>`}</select></label><div><button class="btn btn-light" data-turnover-refresh ${busy?'disabled':''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-turnover-import ${turnoverImportStore.status==='ready'?'':'disabled'}>${icon('upload')}${t('导入周数据')}</button></div></div>
    ${turnoverImportStore.error?`<p class="auth-feedback error" role="alert">${t('离职周数据加载失败，请重试。')}</p>`:''}
    <div class="recruitment-chart-grid idl-chart-grid">${chartPanel('idl-turnover','IDL离职情况',data?`${turnoverPeriodLabel(data)} · ${t('在职截止日期')} ${dateLabel(data.snapshotDate)}`:t(busy?'正在加载…':'暂无离职数据'),legend)}</div>
    ${data?`<div class="table-responsive"><table class="table turnover-summary-table"><thead><tr>${['BU','在职','离职','离职率'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row" data-source-content>${e(row.group)}</th><td>${number(row.active)}</td><td>${leaverButton(row.resignations,row.group)}</td><td>${turnoverRate(row)===null?'—':rateLabel(turnoverRate(row)*100)}</td></tr>`).join('')}</tbody></table></div><div class="idl-turnover-summary"><span>${t('合计')}</span><span>${t('在职')} <strong>${number(total.active)}</strong></span><span>${t('离职')} ${leaverButton(total.resignations,'')}</span><span>${t('离职率')} <strong>${turnoverRate(total)===null?'—':rateLabel(turnoverRate(total)*100)}</strong></span></div>`:''}
  </section>`;
}
export function mountIDLTurnoverChart(_sync,{enteredAt}={}) {
  const {data,rows}=context();
  if(!data){chartEmpty('idl-turnover',false);return;}
  chart('idl-turnover','bar',rows.map(row=>row.group),[
    {...barSet('在职',rows.map(row=>row.active)),maxBarThickness:48,order:1},
    {...barSet('离职',rows.map(row=>row.resignations),colors.orange),maxBarThickness:48,order:1},
    {...lineSet('离职率',rows.map(row=>{const rate=turnoverRate(row);return rate===null?null:rate*100;}),colors.purple),type:'line',yAxisID:'achievement',order:0,fill:false,pointRadius:4,pointHoverRadius:6,pointBackgroundColor:'#fff',pointBorderWidth:2,borderWidth:3,valueLabel:rateLabel},
  ],{
    inlinePlugins:[valueLabels],layout:{padding:{top:24}},animation:pageChartAnimation(enteredAt),interaction:{mode:'index',intersect:false},
    onClick:(_event,elements)=>{const hit=elements.find(item=>item.datasetIndex===1);if(hit)openTurnoverDetails(data.start,rows[hit.index].group);},
    scales:{y:{beginAtZero:true,title:{display:true,text:t('人数')},ticks:{precision:0},grid:{color:colors.grid},border:{display:false}},achievement:{type:'linear',position:'right',beginAtZero:true,title:{display:true,text:t('离职率'),color:colors.purple},ticks:{color:colors.purple,callback:rateLabel},grid:{drawOnChartArea:false},border:{display:false}}},
    plugins:{tooltip:{backgroundColor:colors.text,padding:11,cornerRadius:6,callbacks:{label:context=>`${context.dataset.label}: ${context.dataset.yAxisID==='achievement'?rateLabel(context.parsed.y):number(context.parsed.y)}`}}},
  });chartEmpty('idl-turnover',true);
}
export function bindIDLTurnover(root=document,{load=true}={}) {
  const section=root.querySelector('.idl-turnover-section');if(!section)return;
  section.querySelector('[data-turnover-week]').addEventListener('change',event=>{selectedWeek=event.target.value;updateSection();});
  section.querySelector('[data-turnover-refresh]').addEventListener('click',()=>turnoverImportStore.load({refresh:true}));
  section.querySelector('[data-turnover-import]').addEventListener('click',()=>openTurnoverImport(start=>{selectedWeek=start;updateSection();}));
  section.querySelectorAll('[data-turnover-details]').forEach(button=>button.addEventListener('click',()=>{const data=currentTurnoverWeek();if(data)openTurnoverDetails(data.start,button.dataset.turnoverDetails);}));
  syncTurnoverDialogs();if(load&&turnoverImportStore.status==='idle')turnoverImportStore.load();
}
function updateSection() {
  if(typeof document==='undefined')return;
  const section=document.querySelector('.idl-turnover-section');
  if(section){section.outerHTML=renderIDLTurnover();mountIDLTurnoverChart(null,{});bindIDLTurnover(document,{load:false});localize(document.querySelector('.idl-turnover-section'));}
  syncTurnoverDialogs();
}
turnoverImportStore.addEventListener('change',updateSection);
