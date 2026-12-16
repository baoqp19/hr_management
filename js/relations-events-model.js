import {dateOffset,today} from './utils.js';
import {parseDepartureDate} from './turnover-import-model.js';
import {eventSections,validateModuleEntry} from './module-model.js';

export function eventWeek(rows, day=today()) {
  const weekday=new Date(day+'T00:00:00Z').getUTCDay();
  const start=dateOffset(-((weekday+6)%7),day);
  const end=dateOffset(6,start);
  return eventPeriod(rows,{start,end});
}

export function eventPeriod(rows,{start,end}) {
  const result={start,end};
  for(const section of eventSections) {
    const all=rows.filter(row=>row.relationSection===section);
    const weekly=all.filter(row=>row.date && row.date>=start && row.date<=end);
    result[section]={all,weekly,pending:all.filter(row=>!row.date),
      people:new Set(weekly.map(row=>row.employeeId?.trim().toUpperCase()).filter(Boolean)).size};
  }
  return result;
}

export function eventEntry(section,fields,id=crypto.randomUUID(),revision=null) {
  return validateModuleEntry({...fields,id,revision,module:'relations',relationSection:section,status:fields.date?'已完成':'待开展'});
}

// Keep identical rows as separate events, but skip them when the same workbook is imported again.
export async function workbookEvents({sheets}) {
  const entries=[], copies=new Map();
  for(const [section,name,dateHeader,detailHeader] of [
    ['injury','工伤','事发日期','事故类别'],['penalty','奖惩','奖惩日期','处分类型']
  ]) {
    const sheet=sheets.find(item=>item.name.trim()===name);
    if(!sheet) throw Error('EVENT_SHEET');
    const headers=sheet.rows[0].map(v=>String(v??'').trim());
    const dateIndex=headers.indexOf(dateHeader), idIndex=headers.indexOf('工号');
    if(dateIndex<0 || idIndex<0) throw Error('EVENT_HEADER');
    // The penalty category has no column heading in the monthly workbook.
    const detailIndex=section==='penalty' && !headers[7] ? 7 : headers.indexOf(detailHeader);
    for(const [index,row] of sheet.rows.entries()) {
      if(!index || !row.some(v=>String(v??'').trim())) continue;
      const employeeId=String(row[idIndex]??'').trim();
      const date=parseDepartureDate(row[dateIndex],sheet.date1904);
      const fields={date,employeeId,name:String(row[headers.indexOf('姓名')]??'').trim(),detail:String(row[detailIndex]??'').trim()};
      const key=JSON.stringify([section,fields]);
      const copy=copies.get(key)||0;
      copies.set(key,copy+1);
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key+copy));
      const id='event-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      entries.push(eventEntry(section,fields,id));
    }
  }
  return entries;
}
