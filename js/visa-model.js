// All source columns stay editable; date-only arithmetic uses Vietnam calendar days.
export const visaFields = [
  ['sequence','序号'], ['name','姓名'], ['passport','护照号'], ['lastEntry','最近入境批次','date'],
  ['businessGroup','事业群'], ['division','处级单位'], ['department','部级单位'], ['section','处职单位'],
  ['employeeId','工号'], ['pinyin','名字拼音'], ['birthDate','出生日期','date'], ['visaNumber','签证号码'],
  ['visaStart','签证开始日','date'], ['visaExpiry','签证到期','date'], ['visaType','签证类别'], ['notes','备注'],
];
export const validVisaDate = value => typeof value === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const fail = code => { throw new Error(code); };
export function visaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function visaDaysLeft(row, today = visaToday()) {
  return validVisaDate(row.visaExpiry) && validVisaDate(today) ? Math.round((Date.parse(row.visaExpiry)-Date.parse(today))/86400000) : null;
}
export function visaStatus(row, today) {
  const days = visaDaysLeft(row,today);
  return days === null ? 'missing' : days < 0 ? 'expired' : days <= 10 ? 'soon' : 'valid';
}
export function filterVisas(rows,{status='soon',search='',today=visaToday()}={}) {
  const query=search.trim().toLocaleLowerCase();
  return rows.filter(row => (status==='all'||visaStatus(row,today)===status)
    && (!query||visaFields.some(([key])=>String(row[key]??'').toLocaleLowerCase().includes(query))))
    .sort((a,b)=>(a.visaExpiry||'9999').localeCompare(b.visaExpiry||'9999')||a.name.localeCompare(b.name));
}
export function emptyVisaRecord() { return {id:'chinese-staff',revision:null,rows:[],source:''}; }
export function validateVisaRecord(input,{remote=false}={}) {
  const rows=input?.rows??(remote?[]:null);
  const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
  if(!input||input.id!=='chinese-staff'||!Array.isArray(rows)||rows.length>5000)fail('INVALID_VISA_DATA');
  const ids=new Set();
  const clean=rows.map(row=>{
    if(!row||!validId(row.id)||ids.has(row.id))fail('INVALID_VISA_DATA');
    ids.add(row.id);const result={id:row.id};
    for(const [key,,type] of visaFields) {
      const value=row[key]??'';
      if(typeof value!=='string'||value.length>(key==='notes'?3000:300)||(type==='date'&&value&&!validVisaDate(value)))fail('INVALID_VISA_DATA');
      result[key]=value.trim();
    }
    if(!['name','passport','employeeId','pinyin','businessGroup'].some(key=>result[key]))fail('INVALID_VISA_DATA');
    return result;
  });
  const revision=input.revision??null;
  if(revision!==null&&!validId(revision))fail('INVALID_VISA_DATA');
  if(typeof (input.source??'')!=='string'||(input.source??'').length>300)fail('INVALID_VISA_DATA');
  if(remote&&revision!==null&&(!input.updatedAt||!Number.isFinite(Date.parse(input.updatedAt))))fail('INVALID_VISA_DATA');
  return {id:'chinese-staff',rows:clean,source:input.source??'',revision,...(input.updatedAt?{updatedAt:input.updatedAt}:{})};
}
export function parseVisaDate(value,date1904=false) {
  if(value===null||value===undefined||String(value).trim()==='')return '';
  if(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=109574) {
    const serial=Math.floor(value);
    if(!date1904&&serial===60)return null; // Excel's fictitious 1900-02-29.
    const date=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:serial<60?31:30)+serial*86400000).toISOString().slice(0,10);
    return validVisaDate(date)?date:null;
  }
  const text=String(value).trim();
  const ymd=/^((?:19|20|21)\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T].*)?$/.exec(text);
  const dmy=/^(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20|21)\d{2})$/.exec(text);
  const parts=ymd?ymd.slice(1,4):dmy?[dmy[3],dmy[2],dmy[1]]:null;
  const date=parts?.map((v,i)=>i?v.padStart(2,'0'):v).join('-');
  return validVisaDate(date)?date:null;
}
const normalized=value=>String(value??'').replace(/[\s()（）/]/g,'').toLowerCase();
export function importVisaTable(table) {
  const headerRow=table.rows.findIndex(row=>row.some(v=>normalized(v)==='姓名')&&row.some(v=>['签证到期','签证到期日','签证到期日期'].includes(normalized(v))));
  if(headerRow<0)fail('VISA_HEADERS');
  const headers=table.rows[headerRow].map(normalized);
  const mapping=visaFields.map(([key,label])=>headers.findIndex(v=>key==='birthDate'?v.startsWith('出生日期'):key==='visaExpiry'?['签证到期','签证到期日','签证到期日期'].includes(v):v===normalized(label)));
  const rows=[];let skipped=0;const warnings=[];
  for(let i=headerRow+1;i<table.rows.length;i++) {
    const source=table.rows[i];
    if(!source.some(v=>v!==null&&v!==undefined&&String(v).trim()!==''))continue;
    const row={id:`visa-row-${i+1}`};const dateNotes=[];
    for(let j=0;j<visaFields.length;j++) {
      const [key,,type]=visaFields[j], col=mapping[j];
      const value=col<0?'':source[col];
      if(type==='date') {
        row[key]=parseVisaDate(value,table.date1904);
        if(row[key]===null) {row[key]='';dateNotes.push(`${visaFields[j][1]}: ${String(value)}`);warnings.push({row:i+1,field:visaFields[j][1]});}
      } else row[key]=String(col<0?'':table.displayRows?.[i]?.[col]??value??'').trim();
    }
    if(!row.name) {if(Object.entries(row).every(([key,value])=>['id','sequence'].includes(key)||!value)){skipped++;continue;}warnings.push({row:i+1,field:'姓名'});}
    if(dateNotes.length)row.notes=[row.notes,`原始日期待核对（Excel ${i+1}）: ${dateNotes.join('; ')}`].filter(Boolean).join('\n');
    rows.push(row);
  }
  if(!rows.length)fail('VISA_EMPTY');
  return {rows:validateVisaRecord({...emptyVisaRecord(),rows}).rows,skipped,warnings};
}
