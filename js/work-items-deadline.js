import {today} from './utils.js';

export function workItemDeadline(date,progress,currentDate=today()) {
  if(Number(progress)>=100||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const timestamp=Date.parse(`${date}T00:00:00Z`);
  if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date)return null;
  const days=Math.round((timestamp-Date.parse(`${currentDate}T00:00:00Z`))/86400000);
  return days<0?'overdue':days<=2?'soon':null;
}
