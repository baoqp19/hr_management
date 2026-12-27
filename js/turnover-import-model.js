import { dateOffset, today } from './utils.js';

export const turnoverGroups = ['BU1','BU3','周边'];
export const operationsGroup = '运营管理处 VN';
export const organizationGroups = [operationsGroup,'周边'];
export const allTurnoverGroups = [...turnoverGroups,operationsGroup];
export function recordGroups(active) {
  return active&&('BU1' in active||'BU3' in active)?turnoverGroups:organizationGroups;
}
export const employeeFields = ['employeeId','name','group','department','supervisor','grade','reason','departureDate'];
export const fieldNames = {employeeId:'工号',name:'姓名',group:'统计单位',department:'部门',supervisor:'主管',grade:'职级',reason:'离职原因',departureDate:'离职日期'};
export const fieldAliases = {
  employeeId:['工号','立讯工号','员工编号','员工工号','人员编号','人员号','ma nhan vien','manv','msnv','employee id','employee code','emp id','id'],
  name:['姓名','员工姓名','ho ten','ho va ten','ten nhan vien','name','employee name','full name'],
  group:['所属处级单位','统计单位','bu','事业部','事业群','单位','所属单位','所属BU/中央单位','所属总处级单位','khoi','don vi','business unit','group'],
  department:['部门','部门名称','所属部门','一级部门','bo phan','phong ban','department','dept'],
  supervisor:['主管','直属主管','直接主管','主管姓名','直属上级','上级主管','chu quan','quan ly','quan ly truc tiep','supervisor','manager','line manager'],
  grade:['职级','级别','职等','级等','職級','cap bac','cap','bac','grade','level','job grade'],
  reason:['离职原因','离职原因1','离职理由','离职原因说明','ly do nghi viec','ly do','reason','resignation reason','termination reason'],
  departureDate:['离职日期','离职时间','最后工作日','实际离职日期','ngay nghi viec','ngay nghi','ngay thoi viec','termination date','departure date','resignation date','last working day'],
};
export const normalizeHeader = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[\s_\-()（）.:：/]+/g,'');
export function validTurnoverDate(value) {
  return typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function recentTurnoverPeriod(asOf=today()) {
  if(!validTurnoverDate(asOf))fail('INVALID_TURNOVER_WEEK');
  return {start:dateOffset(-6,asOf),end:asOf};
}
export function turnoverFileDate(name) {
  const match=/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?!\d)/.exec(name||'');
  const value=match?`${match[1]}-${match[2]}-${match[3]}`:null;
  return validTurnoverDate(value)?value:null;
}
export function parseDepartureDate(value, date1904 = false) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0,10);
  if (typeof value === 'number' && Number.isFinite(value)) {
    if(value<0||value>100000)return null;
    const date = new Date(Date.UTC(date1904 ? 1904 : 1899,date1904 ? 0 : 11,date1904 ? 1 : 30) + Math.floor(value)*86400000).toISOString().slice(0,10);
    return validTurnoverDate(date) ? date : null;
  }
  const text = String(value ?? '').trim();
  const ymd = /^(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?(?:[ T].*)?$/.exec(text);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?:\s.*)?$/.exec(text);
  const parts = ymd ? ymd.slice(1,4) : dmy ? [dmy[3],dmy[2],dmy[1]] : null;
  const date = parts?.map((part,i)=>i ? part.padStart(2,'0') : part).join('-');
  return validTurnoverDate(date) ? date : null;
}
export function canonicalGroup(value) {
  const text=normalizeHeader(value);
  if (/^bu0?1$/.test(text)) return 'BU1';
  if (/^bu0?3$/.test(text)) return 'BU3';
  if (['周边','周边单位','周邊','peripheral','surrounding','ngoaivi'].includes(text)) return '周边';
  if (/^(?:\d+)?运营管理处vn$/.test(text)) return operationsGroup;
  return null;
}
export function organizationGroup(value) {
  return canonicalGroup(value)===operationsGroup?operationsGroup:'周边';
}
export const rosterFields = kind => kind==='active' ? ['employeeId','group','grade'] : employeeFields;
export const requiredRosterFields = kind => kind==='active' ? rosterFields(kind) : ['employeeId','name','group','grade','departureDate'];
export function detectHeader(rows, kind) {
  const fields=rosterFields(kind);
  let best={headerRow:0,mapping:{},score:-1};
  rows.slice(0,30).forEach((row,headerRow)=>{
    const mapping={}; let score=0;
    for (const field of fields) {
      const aliases=fieldAliases[field].map(normalizeHeader);
      const matches=row.map((value,index)=>aliases.includes(normalizeHeader(value)) ? index : -1).filter(index=>index>=0);
      // Prefer the organization's employee code when both personnel numbers and codes exist.
      const preferred=matches.length>1 ? Math.min(...matches.map(index=>aliases.indexOf(normalizeHeader(row[index])))) : -1;
      const chosen=matches.length>1 ? matches.filter(index=>aliases.indexOf(normalizeHeader(row[index]))===preferred) : matches;
      mapping[field]=chosen.length===1 ? chosen[0] : -1;
      if (mapping[field]>=0)score+=['employeeId','group'].includes(field) ? 3 : 1;
    }
    if(score>best.score)best={headerRow,mapping,score};
  });
  return best;
}
const fail = (code, row) => { const error=new Error(code);error.code=code;if(row)error.row=row;throw error; };
export function mapRoster(table, {kind,headerRow,mapping,groups={}}) {
  const fields=rosterFields(kind);
  const required=requiredRosterFields(kind);
  if (!Number.isInteger(headerRow) || headerRow<0 || headerRow>=table.rows.length)fail('TURNOVER_MAPPING');
  const used=fields.map(field=>mapping[field]).filter(index=>Number.isInteger(index)&&index>=0);
  if(required.some(field=>!Number.isInteger(mapping[field])||mapping[field]<0) || new Set(used).size!==used.length)fail('TURNOVER_MAPPING');
  const records=[];const seen=new Map();let duplicates=0, skippedGrade=0;
  const pending=[];
  let previousDate=null;
  function add(record,line) {
    const key=kind==='leavers'?`${record.employeeId}\u0000${record.departureDate}`:record.employeeId;
    if(seen.has(key)) {
      const first=seen.get(key);
      if(Object.keys(first).some(field=>field!=='estimatedDate' && first[field]!==record[field]))fail('TURNOVER_DUPLICATE',line);
      if(!record.estimatedDate)delete first.estimatedDate;
      duplicates++;return;
    }
    seen.set(key,record);records.push(record);
  }
  for(let index=headerRow+1;index<table.rows.length;index++) {
    const row=table.rows[index];
    if(row.every(value=>value===null || value===undefined || String(value).trim()===''))continue;
    const read=field=>mapping[field]>=0 ? (field==='departureDate'?row[mapping[field]]:table.displayRows?.[index]?.[mapping[field]]??row[mapping[field]]) : null;
    const employeeId=String(read('employeeId') ?? '').trim();
    if(['合计','总计','小计','total','grandtotal'].includes(normalizeHeader(employeeId)))continue;
    const grade=String(read('grade')??'').trim();
    if(!grade || /^(?:[-—–]+|N\/?A|无|无职级|无级别|không có cấp)$/i.test(grade)){skippedGrade++;continue;}
    if(!employeeId || employeeId.length>100)fail('TURNOVER_EMPLOYEE_ID',index+1);
    const groupValue=String(read('group')??'').trim();
    const organizationColumn=normalizeHeader(table.rows[headerRow][mapping.group])===normalizeHeader('所属处级单位');
    const group=(Object.hasOwn(groups,groupValue)?groups[groupValue]:null)||(organizationColumn?organizationGroup(groupValue):canonicalGroup(groupValue));
    if(!allTurnoverGroups.includes(group))fail('TURNOVER_GROUP',index+1);
    const record={employeeId,group};
    if(kind==='leavers') {
      for(const field of ['name','department','supervisor','grade','reason'])record[field]=String(read(field) ?? '').trim();
      if(!record.name)fail('TURNOVER_NAME',index+1);
      const rawDate=read('departureDate');
      if(!String(rawDate??'').trim()) {
        pending.push({record,line:index+1});
        continue;
      }
      record.departureDate=parseDepartureDate(rawDate,table.date1904);
      if(!record.departureDate)fail('TURNOVER_DATE',index+1);
      // Interpolate in original file order before selecting the reporting week.
      if(pending.length) {
        if(!previousDate)fail('TURNOVER_DATE_BOUNDS',pending[0].line);
        const days=(Date.parse(record.departureDate)-Date.parse(previousDate))/86400000;
        pending.forEach(({record:missing,line},i)=>{
          missing.departureDate=dateOffset(Math.round(days*(i+1)/(pending.length+1)),previousDate);
          missing.estimatedDate=true;
          add(missing,line);
        });
        pending.length=0;
      }
      previousDate=record.departureDate;
    }
    add(record,index+1);
  }
  if(pending.length)fail('TURNOVER_DATE_BOUNDS',pending[0].line);
  return {records,duplicates,skippedGrade};
}
function cleanText(value, max, required=false) {
  if(typeof value!=='string' || value.length>max || (required&&!value.trim()))fail('INVALID_TURNOVER_WEEK');
  return value.trim();
}
export function validateTurnoverWeek(input,{remote=false}={}) {
  if(!input || !validTurnoverDate(input.start) || input.end!==dateOffset(6,input.start)
    || input.id!==`week-${input.start}` || !validTurnoverDate(input.snapshotDate) || input.snapshotDate<input.start || input.snapshotDate>input.end)fail('INVALID_TURNOVER_WEEK');
  const active={};
  const groups=recordGroups(input.active);
  for(const group of groups) {
    const value=input.active?.[group];
    if(!Number.isSafeInteger(value)||value<0||value>1000000)fail('INVALID_TURNOVER_WEEK');
    active[group]=value;
  }
  const raw=input.leavers ?? (remote ? [] : null);
  if(!Array.isArray(raw)||raw.length>5000)fail('INVALID_TURNOVER_WEEK');
  const seen=new Set();
  const leavers=raw.map(row=>{
    if(!row||!groups.includes(row.group)||!validTurnoverDate(row.departureDate)||row.departureDate<input.start||row.departureDate>input.end||row.departureDate>input.snapshotDate)fail('INVALID_TURNOVER_WEEK');
    const employeeId=cleanText(row.employeeId,100,true);
    if(seen.has(employeeId))fail('INVALID_TURNOVER_WEEK');seen.add(employeeId);
    return {employeeId,group:row.group,departureDate:row.departureDate,...(row.estimatedDate===true?{estimatedDate:true}:{}),name:cleanText(row.name,200,true),department:cleanText(row.department??'',200),supervisor:cleanText(row.supervisor??'',200),grade:cleanText(row.grade??'',100),reason:cleanText(row.reason??'',2000)};
  });
  const revision=input.revision??null;
  if(revision!==null&&(typeof revision!=='string'||!/^[\w-]{1,80}$/.test(revision)))fail('INVALID_TURNOVER_WEEK');
  if(remote&&(!revision||typeof input.updatedAt!=='string'||!Number.isFinite(Date.parse(input.updatedAt))))fail('INVALID_TURNOVER_WEEK');
  const source={active:cleanText(input.source?.active??'',200),leavers:cleanText(input.source?.leavers??'',200)};
  return {id:input.id,start:input.start,end:input.end,snapshotDate:input.snapshotDate,active,leavers,source,revision,...(remote?{updatedAt:input.updatedAt}:{})};
}
export function buildTurnoverWeek({date=today(),snapshotDate=date,active,leavers,source,revision=null}) {
  const {start,end}=recentTurnoverPeriod(date);
  if(active.some(row=>!allTurnoverGroups.includes(row.group)))fail('TURNOVER_GROUP');
  const groups=[...active,...leavers].some(row=>['BU1','BU3'].includes(row.group))?turnoverGroups:organizationGroups;
  const counts=Object.fromEntries(groups.map(group=>[group,active.filter(row=>row.group===group).length]));
  return validateTurnoverWeek({id:`week-${start}`,start,end,snapshotDate,active:counts,leavers:leavers.filter(row=>row.departureDate>=start&&row.departureDate<=end),source,revision});
}
export function turnoverSummary(input) {
  const record=validateTurnoverWeek(input,{remote:true});
  const records=Object.keys(record.active).map(group=>({group,isTotal:false,active:record.active[group],resignations:record.leavers.filter(row=>row.group===group).length}));
  records.push({group:'合计',isTotal:true,active:records.reduce((sum,row)=>sum+row.active,0),resignations:record.leavers.length});
  return {id:record.id,start:record.start,end:record.end,snapshotDate:record.snapshotDate,records,revision:record.revision,updatedAt:record.updatedAt};
}
export function validateTurnoverSummary(input) {
  if(!input||!validTurnoverDate(input.start)||input.id!==`week-${input.start}`||input.end!==dateOffset(6,input.start)
    || !validTurnoverDate(input.snapshotDate)||input.snapshotDate<input.start||input.snapshotDate>input.end||!input.revision||typeof input.revision!=='string'
    || !Number.isFinite(Date.parse(input.updatedAt))||!Array.isArray(input.records)||![3,4].includes(input.records.length))fail('INVALID_TURNOVER_RESPONSE');
  const groups=[...(input.records.length===4?turnoverGroups:organizationGroups),'合计'];
  input.records.forEach((row,index)=>{
    if(row.group!==groups[index]||row.isTotal!==(index===groups.length-1))fail('INVALID_TURNOVER_RESPONSE');
    for(const field of ['active','resignations'])if(!Number.isSafeInteger(row[field])||row[field]<0||row[field]>3000000)fail('INVALID_TURNOVER_RESPONSE');
  });
  for(const field of ['active','resignations'])if(input.records.at(-1)[field]!==input.records.slice(0,-1).reduce((sum,row)=>sum+row[field],0))fail('INVALID_TURNOVER_RESPONSE');
  return {id:input.id,start:input.start,end:input.end,snapshotDate:input.snapshotDate,records:input.records.map(({group,isTotal,active,resignations})=>({group,isTotal,active,resignations})),revision:input.revision,updatedAt:input.updatedAt};
}
