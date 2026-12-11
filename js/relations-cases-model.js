import {parseDepartureDate,normalizeHeader} from './turnover-import-model.js';
import {emptyRelationsWeek,validSummaryDate} from './relations-summary-model.js';
import {dlWeek} from './dl-weekly-data.js';

export const caseFields={date:'日期',month:'月份',site:'广区',channel:'受理渠道',severity:'程度',classification:'分类',identity:'实名/匿名',employeeId:'账号',name:'姓名',bu:'BU',division:'处级',department:'部门',gender:'性别',age:'年龄',businessType:'业务类型',issueType:'问题类型',feedback:'反馈内容',verified:'是否属实',result:'问题处理结果',completionDate:'完成日期',progress:'进度',handlerId:'处理人工号',handlerName:'处理人姓名'};
export const caseStatuses=['待处理','处理中','已完成'];
const longFields=['feedback','result'];
const fail=()=>{throw new Error('INVALID_RELATIONS_CASES');};
const text=(value,max)=>{if(typeof value!=='string'||value.length>max)fail();return value.trim();};
export function caseStatus(progress) {
  const value=normalizeHeader(progress);
  if(/未完成|未解决|chuahoanthanh|chuaxuly|notcompleted|unresolved|pending/.test(value))return '待处理';
  if(/已完成|已解决|^完成$|dahoanthanh|daxuly|completed|resolved|^done$/.test(value))return '已完成';
  if(/处理中|进行中|dangxuly|dangthuchien|inprogress/.test(value))return '处理中';
  return '待处理';
}
export function validateCase(row) {
  if(!row || typeof row.id!=='string' || !/^[\w-]{1,80}$/.test(row.id) || !validSummaryDate(row.date))fail();
  const result={id:row.id};
  for(const key of Object.keys(caseFields))result[key]=text(row[key]??'',longFields.includes(key)?12000:120);
  if(result.completionDate && !validSummaryDate(result.completionDate))fail();
  if(!['咨询','投诉'].includes(result.classification) || !result.feedback)fail();
  return result;
}
export function validateCasesRecord(input,{remote=false}={}) {
  const raw=input?.entries??(remote?[]:null);
  if(!input || !Array.isArray(raw) || raw.length>5000)fail();
  const entries=raw.map(validateCase);
  if(new Set(entries.map(row=>row.id)).size!==entries.length)fail();
  const revision=input.revision??null;
  if(revision!==null && (typeof revision!=='string'||!/^[\w-]{1,80}$/.test(revision)))fail();
  if(remote && (!revision || typeof input.updatedAt!=='string' || !Number.isFinite(Date.parse(input.updatedAt))))fail();
  return {entries,source:text(input.source??'',200),revision,...(remote?{updatedAt:input.updatedAt}:{})};
}
const hash=value=>{let code=2166136261;for(const char of value){code^=char.codePointAt(0);code=Math.imul(code,16777619);}return (code>>>0).toString(16);};
export function mapCasesTable(rows,{date1904=false}={}) {
  const header=rows.findIndex(row=>['反馈内容','业务类型','问题类型'].every(field=>row.some(cell=>String(cell??'').trim()===field)));
  if(header<0)throw new Error('RELATIONS_FILE_HEADER');
  const names=rows[header].map(value=>String(value??'').trim());
  const columns={};
  for(const [key,label] of Object.entries(caseFields)) {
    const aliases=key==='classification'?['分类','咨询']:key==='completionDate'?['完成日期','处理日期']:key==='month'?['月份']: [label];
    const matches=names.flatMap((name,index)=>aliases.includes(name)?[index]:[]);
    if(matches.length>1 && key!=='date')throw new Error('RELATIONS_FILE_HEADER');
    columns[key]=matches[0]??-1;
  }
  // The supplied workbook has a second 日期 column containing month labels.
  const dates=names.flatMap((name,index)=>name==='日期'?[index]:[]);
  if(dates.length>2 || !dates.length)throw new Error('RELATIONS_FILE_HEADER');
  if(dates.length===2 && columns.month<0)columns.month=dates[1];
  if(['date','classification','feedback','businessType','issueType','progress'].some(key=>columns[key]<0))throw new Error('RELATIONS_FILE_HEADER');
  const seen=new Map();const entries=[];
  for(let index=header+1;index<rows.length;index++) {
    if(rows[index].every(value=>value===null||value===undefined||String(value).trim()===''))continue;
    try {
      const entry=Object.fromEntries(Object.keys(caseFields).map(key=>[key,String(rows[index][columns[key]]??'').trim()]));
      entry.date=parseDepartureDate(rows[index][columns.date],date1904)??'';
      entry.completionDate=String(rows[index][columns.completionDate]??'').trim() ? parseDepartureDate(rows[index][columns.completionDate],date1904)??'invalid' : '';
      const classification=normalizeHeader(entry.classification);
      if(['投诉','khieunai','complaint'].includes(classification))entry.classification='投诉';
      else if(['咨询','tuvan','consultation'].includes(classification))entry.classification='咨询';
      const key=hash(JSON.stringify([entry.date,entry.channel,entry.feedback,entry.employeeId,entry.name]));
      const occurrence=(seen.get(key)??0)+1;seen.set(key,occurrence);
      entries.push(validateCase({...entry,id:`case-${key}-${occurrence}`}));
    } catch {const error=new Error('RELATIONS_FILE_ROW');error.row=index+1;throw error;}
  }
  if(!entries.length || entries.length>5000)throw new Error('RELATIONS_FILE_ROW');
  return entries;
}
export function summarizeCases(entries,{asOf,syncedAt=new Date().toISOString(),source='relations-cases'}={}) {
  const weeks=new Map();
  const add=(items,label)=>{const found=items.find(item=>item.label===label);if(found)found.count++;else items.push({label,count:1});};
  for(const entry of entries) {
    if(entry.date>asOf)continue;
    const start=dlWeek(entry.date).start;
    const week=weeks.get(start)??{...emptyRelationsWeek(start),handlingStatuses:[]};
    week.total++;week[entry.classification==='投诉'?'complaints':'consultations']++;
    add(week.classification,entry.classification);add(week.businessTypes,entry.businessType||'未分类');add(week.issueTypes,entry.issueType||'未分类');add(week.handlingStatuses,caseStatus(entry.progress));
    weeks.set(start,week);
  }
  for(const week of weeks.values())for(const key of ['classification','businessTypes','issueTypes','handlingStatuses'])week[key].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
  return {source,syncedAt,asOf,invalidDates:0,weeks:[...weeks.values()].sort((a,b)=>b.start.localeCompare(a.start))};
}
