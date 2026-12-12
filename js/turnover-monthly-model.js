import {dateOffset} from './utils.js';
import {validateTurnoverWeek,recordGroups,validTurnoverDate} from './turnover-import-model.js';

export function turnoverMonthRange(month) {
  const start=`${month}-01`;
  if(!/^20\d{2}-\d{2}$/.test(month)||!validTurnoverDate(start))throw new Error('INVALID_TURNOVER_MONTH');
  const next=new Date(`${start}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth()+1);
  return {start,end:dateOffset(-1,next.toISOString().slice(0,10))};
}

export function turnoverMonths(weeks) {
  const months=new Set();
  for(const week of weeks) {
    for(let day=week.start;day<=week.snapshotDate;day=dateOffset(1,day))months.add(day.slice(0,7));
  }
  return [...months].sort().reverse();
}

export function monthSources(weeks,month) {
  const {start,end}=turnoverMonthRange(month);
  return weeks.filter(week=>week.start<=end&&week.snapshotDate>=start);
}

// Each day comes from the most recent report covering it. Overlapping weekly
// uploads can therefore correct a day without counting the same departures twice.
export function monthlyTurnover(input,month) {
  const {start,end}=turnoverMonthRange(month);
  const available=input.map(row=>validateTurnoverWeek(row,{remote:true}))
    .sort((a,b)=>b.snapshotDate.localeCompare(a.snapshotDate)||b.updatedAt.localeCompare(a.updatedAt)||b.start.localeCompare(a.start));
  const basis=available.find(week=>week.snapshotDate>=start&&week.snapshotDate<=end)||available[0];
  const groups=recordGroups(basis?.active);
  const weeks=available.filter(week=>recordGroups(week.active)===groups);
  const coverage=new Map();
  for(const week of weeks) {
    for(let day=week.start;day<=week.snapshotDate;day=dateOffset(1,day)) {
      if(day>=start&&day<=end&&!coverage.has(day))coverage.set(day,week);
    }
  }
  const days=[...coverage.keys()].sort();
  if(!days.length)return null;
  const seen=new Set(),leavers=[];
  for(const day of days) {
    for(const row of coverage.get(day).leavers.filter(row=>row.departureDate===day)) {
      const key=`${row.employeeId}\u0000${row.departureDate}`;
      if(!seen.has(key)){seen.add(key);leavers.push(row);}
    }
  }
  const snapshot=weeks.find(week=>week.snapshotDate>=start&&week.snapshotDate<=end);
  const records=groups.map(group=>({group,isTotal:false,active:snapshot ? snapshot.active[group]??0 : null,resignations:leavers.filter(row=>row.group===group).length}));
  records.push({group:'合计',isTotal:true,active:snapshot?records.reduce((sum,row)=>sum+row.active,0):null,resignations:leavers.length});
  return {id:`month-${month}`,month,start,end,snapshotDate:snapshot?.snapshotDate??null,records,
    leavers:leavers.sort((a,b)=>a.departureDate.localeCompare(b.departureDate)||a.employeeId.localeCompare(b.employeeId)),
    coveredDays:days.length,totalDays:Number(end.slice(8)),coverageStart:days[0],coverageEnd:days.at(-1),
    complete:days.length===Number(end.slice(8)),excludedWeeks:available.length-weeks.length};
}
