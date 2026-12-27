import {caseStatus} from '../js/relations-cases-model.js';
import {parseDate} from './data-mapper.js';
import {dlWeek} from '../js/dl-weekly-data.js';
import {emptyRelationsWeek,validSummaryDate} from '../js/relations-summary-model.js';

const clean=value=>String(value ?? '').normalize('NFKC').trim();
const label=value=>{const text=clean(value);return text && text.length<=120 ? text : '未分类';};
const fields={date:'日期',classification:'分类',businessTypes:'业务类型',issueTypes:'问题类型'};
const add=(slices,value)=>{const item=slices.find(item=>item.label===value);if(item)item.count++;else slices.push({label:value,count:1});};

// Only these categorical columns cross the API boundary. Names, feedback,
// employee IDs, case details and handling results never enter the response.
export function mapRelationsSummary(values,{asOf}={}) {
  if(!validSummaryDate(asOf))throw new Error('RELATIONS_INVALID_DATE');
  const header=values.findIndex(row=>Object.values(fields).every(field=>row.some(cell=>clean(cell)===field)));
  if (header<0) throw new Error('RELATIONS_HEADER_MISSING');
  const columns=Object.fromEntries(Object.entries(fields).map(([key,name])=>{
    const matches=values[header].flatMap((cell,index)=>clean(cell)===name ? [index] : []);
    if(matches.length!==1)throw new Error('RELATIONS_AMBIGUOUS_HEADER');
    return [key,matches[0]];
  }));
  const progress=values[header].findIndex(cell=>clean(cell)==='进度');
  const weeks=new Map();
  let invalidDates=0;
  for (const cells of values.slice(header+1)) {
    if (!Object.values(columns).some(index=>clean(cells[index]))) continue;
    const date=parseDate(cells[columns.date],{dateOrder:'DMY'});
    if (!date) {invalidDates++;continue;}
    if (date>asOf) continue;
    const start=dlWeek(date).start;
    const row=weeks.get(start) || emptyRelationsWeek(start);
    row.total++;
    if(progress>=0)add(row.handlingStatuses??=[],caseStatus(cells[progress]));
    const classification=label(cells[columns.classification]);
    for (const field of ['classification','businessTypes','issueTypes']) add(row[field],label(cells[columns[field]]));
    if (classification==='投诉') row.complaints++;
    if (classification==='咨询') row.consultations++;
    weeks.set(start,row);
  }
  for (const row of weeks.values()) for (const field of ['classification','businessTypes','issueTypes']) row[field].sort((a,b)=>b.count-a.count || a.label.localeCompare(b.label));
  return {asOf,invalidDates,weeks:[...weeks.values()].sort((a,b)=>b.start.localeCompare(a.start))};
}
