import {chart,barSet,lineSet,colors} from './charts.js';
import {chartPanel,chartEmpty} from './recruitment-ui.js';
import {valueLabels} from './chart-value-labels.js';
import {pageChartAnimation} from './page-motion.js';
import {turnoverRate} from './idl-turnover-data.js';
import {turnoverImportStore} from './turnover-import-store.js';
import {turnoverMonths,monthSources} from './turnover-monthly-model.js';
import {openTurnoverImport,openPreparedTurnover,openTurnoverDetails,syncTurnoverDialogs,closeTurnoverDialogs} from './turnover-import-ui.js';
import {t,getLocale,localize} from './i18n.js';
import {escapeHtml as e,number,dateLabel,icon} from './utils.js';

let selectedWeek='',selectedMode='week',selectedMonth='',monthState=null;
const rateLabel=value=>`${new Intl.NumberFormat(getLocale(),{maximumFractionDigits:2}).format(value)}%`;
export const turnoverPeriodLabel=week=>`${dateLabel(week.start)} – ${dateLabel(week.end)}`;
export function currentTurnoverWeek(start='') {
  return (start ? turnoverImportStore.weeks.find(row=>row.start===start) : turnoverImportStore.weeks.find(row=>row.start===selectedWeek)||turnoverImportStore.weeks[0]) || null;
}
export function resetIDLTurnover(){selectedWeek='';selectedMonth='';selectedMode='week';monthState=null;closeTurnoverDialogs();}
function monthContext() {
  const months=turnoverMonths(turnoverImportStore.weeks),month=months.includes(selectedMonth)?selectedMonth:months[0];
  const key=month?`${turnoverImportStore.epoch}:${month}:${monthSources(turnoverImportStore.weeks,month).map(row=>`${row.id}:${row.revision}`).join(',')}`:'';
  return {month,months,key};
}
function loadMonth() {
  const {month,key}=monthContext();
  if(selectedMode!=='month'||!month||monthState?.key===key)return;
  const state={key,loading:true,data:null,error:null};monthState=state;
  turnoverImportStore.month(month).then(data=>{if(monthState===state){state.data=data;}})
    .catch(error=>{if(monthState===state)state.error=error;})
    .finally(()=>{if(monthState===state){state.loading=false;updateSection();}});
}
function context() {
  const {key}=monthContext(),state=monthState?.key===key?monthState:null;
  const data=selectedMode==='month'?state?.data:currentTurnoverWeek();
  return {data,loading:selectedMode==='month'&&Boolean(key)&&(!state||state.loading),error:state?.error,rows:(data?.records||[]).filter(row=>!row.isTotal)};
}
const leaverButton=(count,group,formatted=number(count))=>`<button class="turnover-count" data-turnover-details="${e(group)}" aria-label="${e(t('查看 {group} 离职人员',{group:t(group||'合计')}))}">${formatted}</button>`;
const rateButton=row=>turnoverRate(row)===null?'—':leaverButton(row.resignations,row.isTotal?'':row.group,rateLabel(turnoverRate(row)*100));
function openDetails(data,group) {return openTurnoverDetails(data.start,group,data.month?data:null);}
export function renderIDLTurnover() {
  const {data,rows,loading,error}=context(),busy=['loading','saving'].includes(turnoverImportStore.status);
  const {months,month}=monthContext();
  const total=data?.records.find(row=>row.isTotal),legend=`<div class="chart-legend"><span><b class="legend-dot"></b>${t('在职')}</span><span><b class="legend-dot orange"></b>${t('离职')}</span><span><b class="legend-line purple"></b>${t('离职率')}</span></div>`;
  return `<section class="idl-turnover-section" aria-label="${t('IDL离职情况')}">
    <div class="turnover-toolbar"><div class="turnover-period-controls"><label>${t('统计方式')}<select class="form-select" data-turnover-mode><option value="week" ${selectedMode==='week'?'selected':''}>${t('按周')}</option><option value="month" ${selectedMode==='month'?'selected':''}>${t('按月')}</option></select></label>${selectedMode==='week'?`<label>${t('报告周')}<select class="form-select" data-turnover-week ${turnoverImportStore.weeks.length?'':'disabled'}>${turnoverImportStore.weeks.length?turnoverImportStore.weeks.map(week=>`<option value="${week.start}" ${week.id===data?.id?'selected':''}>${turnoverPeriodLabel(week)}</option>`).join(''):`<option>${t('暂无数据')}</option>`}</select></label>`:`<label>${t('报告月')}<select class="form-select" data-turnover-month ${months.length?'':'disabled'}>${months.length?months.map(value=>`<option value="${value}" ${value===month?'selected':''}>${value}</option>`).join(''):`<option>${t('暂无数据')}</option>`}</select></label>`}</div><div><button class="btn btn-light" data-turnover-refresh ${busy||loading?'disabled':''}>${icon('arrow-repeat')}${t('刷新数据')}</button><button class="btn btn-primary" data-turnover-import ${turnoverImportStore.status==='ready'?'':'disabled'}>${icon('upload')}${t('导入周数据')}</button><label class="btn btn-light ${turnoverImportStore.status==='ready'?'':'disabled'}">${t('导入已计算记录')}<input class="visually-hidden" type="file" accept=".json" data-turnover-prepared ${turnoverImportStore.status==='ready'?'':'disabled'}></label></div></div>
    ${turnoverImportStore.error?`<p class="auth-feedback error" role="alert">${t('离职周数据加载失败，请重试。')}</p>`:''}
    ${error?`<p class="auth-feedback error" role="alert">${t('月数据加载失败，请刷新重试。')}</p>`:''}
    ${loading?`<p role="status">${t('正在加载…')}</p>`:''}
    ${data?.excludedWeeks?`<p class="turnover-note">${t('部分历史周使用旧分组，需按当前分组重新导入后计入本月。')}</p>`:''}
    ${data?.month?`<p class="turnover-note" data-turnover-coverage>${t(data.complete?'本月数据完整':'本月数据尚未完整')} · ${t('已覆盖 {covered}/{total} 天',{covered:data.coveredDays,total:data.totalDays})} · ${dateLabel(data.coverageStart)} – ${dateLabel(data.coverageEnd)}${!data.snapshotDate?` · ${t('本月没有在职快照，离职率暂不可计算')}`:''}</p>`:''}
    <div class="recruitment-chart-grid idl-chart-grid">${chartPanel('idl-turnover','IDL离职情况',data?`${turnoverPeriodLabel(data)}${data.snapshotDate?` · ${t('在职截止日期')} ${dateLabel(data.snapshotDate)}`:''}`:t(busy||loading?'正在加载…':'暂无离职数据'),legend)}</div>
    ${data?`<div class="table-responsive"><table class="table turnover-summary-table"><thead><tr>${['统计单位','在职','离职','离职率'].map(label=>`<th scope="col">${t(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row" data-source-content>${e(t(row.group))}</th><td>${number(row.active)}</td><td>${leaverButton(row.resignations,row.group)}</td><td>${rateButton(row)}</td></tr>`).join('')}</tbody></table></div><div class="idl-turnover-summary"><span>${t('合计')}</span><span>${t('在职')} <strong>${number(total.active)}</strong></span><span>${t('离职')} ${leaverButton(total.resignations,'')}</span><span>${t('离职率')} ${rateButton(total)}</span></div><p class="turnover-note">${t('离职率 = 离职人数 ÷（在职人数 + 离职人数）× 100%')}</p>`:''}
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
    onClick:(_event,elements)=>{const hit=elements.find(item=>item.datasetIndex===1||item.datasetIndex===2);if(hit)openDetails(data,rows[hit.index].group);},
    scales:{y:{beginAtZero:true,title:{display:true,text:t('人数')},ticks:{precision:0},grid:{color:colors.grid},border:{display:false}},achievement:{type:'linear',position:'right',beginAtZero:true,title:{display:true,text:t('离职率'),color:colors.purple},ticks:{color:colors.purple,callback:rateLabel},grid:{drawOnChartArea:false},border:{display:false}}},
    plugins:{tooltip:{backgroundColor:colors.text,padding:11,cornerRadius:6,callbacks:{label:context=>`${context.dataset.label}: ${context.dataset.yAxisID==='achievement'?rateLabel(context.parsed.y):number(context.parsed.y)}`}}},
  });chartEmpty('idl-turnover',true);
}
export function bindIDLTurnover(root=document,{load=true}={}) {
  const section=root.querySelector('.idl-turnover-section');if(!section)return;
  section.querySelector('[data-turnover-mode]').addEventListener('change',event=>{selectedMode=event.target.value;updateSection();});
  section.querySelector('[data-turnover-week]')?.addEventListener('change',event=>{selectedWeek=event.target.value;updateSection();});
  section.querySelector('[data-turnover-month]')?.addEventListener('change',event=>{selectedMonth=event.target.value;updateSection();});
  section.querySelector('[data-turnover-refresh]').addEventListener('click',()=>{monthState=null;turnoverImportStore.load({refresh:true});});
  section.querySelector('[data-turnover-import]').addEventListener('click',()=>openTurnoverImport(start=>{selectedWeek=start;selectedMode='week';updateSection();}));
  section.querySelectorAll('[data-turnover-details]').forEach(button=>button.addEventListener('click',()=>{const {data}=context();if(data)openDetails(data,button.dataset.turnoverDetails);}));
  section.querySelector('[data-turnover-prepared]').addEventListener('change',event=>{const file=event.target.files?.[0];if(file)openPreparedTurnover(file,start=>{selectedWeek=start;selectedMode='week';updateSection();});event.target.value='';});
  loadMonth();
  syncTurnoverDialogs();if(load&&turnoverImportStore.status==='idle')turnoverImportStore.load();
}
function updateSection() {
  if(typeof document==='undefined')return;
  const section=document.querySelector('.idl-turnover-section');
  if(section){section.outerHTML=renderIDLTurnover();mountIDLTurnoverChart(null,{});bindIDLTurnover(document,{load:false});localize(document.querySelector('.idl-turnover-section'));}
  syncTurnoverDialogs();
}
turnoverImportStore.addEventListener('change',updateSection);
