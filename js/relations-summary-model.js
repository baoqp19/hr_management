import {dlWeek} from './dl-weekly-data.js';
import {defaultReportWeek} from './report-period.js';
import {today} from './utils.js';

export const validSummaryDate=value=>typeof value==='string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
export function emptyRelationsWeek(start) {
  return {...dlWeek(start),total:0,complaints:0,consultations:0,classification:[],businessTypes:[],issueTypes:[]};
}
export function relationsWeek(data,{week='',asOf=today()}={}) {
  const period=dlWeek(week || defaultReportWeek(asOf).start);
  return data?.weeks?.find(row=>row.start===period.start) || emptyRelationsWeek(period.start);
}

export function validateRelationsSummary(data,{source='google-sheets'}={}) {
  if (!data || data.source!==source || !validSummaryDate(data.asOf) || !Number.isFinite(Date.parse(data.syncedAt))
    || !Number.isSafeInteger(data.invalidDates) || data.invalidDates<0 || !Array.isArray(data.weeks)) throw new Error('INVALID_RELATIONS_SUMMARY');
  const seen=new Set();
  for (const row of data.weeks) {
    if (!validSummaryDate(row.start) || !validSummaryDate(row.end) || row.start!==dlWeek(row.start).start || row.end!==dlWeek(row.start).end || seen.has(row.start)) throw new Error('INVALID_RELATIONS_SUMMARY');
    seen.add(row.start);
    for (const field of ['total','complaints','consultations']) if (!Number.isSafeInteger(row[field]) || row[field]<0 || row[field]>1000000) throw new Error('INVALID_RELATIONS_SUMMARY');
    if (row.complaints+row.consultations>row.total) throw new Error('INVALID_RELATIONS_SUMMARY');
    for (const field of ['classification','businessTypes','issueTypes',...(row.handlingStatuses?['handlingStatuses']:[])]) {
      if (!Array.isArray(row[field])) throw new Error('INVALID_RELATIONS_SUMMARY');
      const labels=new Set();
      for (const slice of row[field]) {
        if (!slice || typeof slice.label!=='string' || !slice.label.trim() || slice.label.length>120 || labels.has(slice.label)
          || !Number.isSafeInteger(slice.count) || slice.count<=0) throw new Error('INVALID_RELATIONS_SUMMARY');
        labels.add(slice.label);
      }
      if (row[field].reduce((sum,slice)=>sum+slice.count,0)!==row.total) throw new Error('INVALID_RELATIONS_SUMMARY');
    }
    if(row.complaints!==(row.classification.find(item=>item.label==='投诉')?.count || 0)
      || row.consultations!==(row.classification.find(item=>item.label==='咨询')?.count || 0))throw new Error('INVALID_RELATIONS_SUMMARY');
  }
  return data;
}
