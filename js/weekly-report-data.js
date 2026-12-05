import { dlWeek, dlWeeklyReport } from './dl-weekly-data.js';
import { completedActivities } from './completed-activities.js';
import { relationSection } from './module-model.js';
import { today, dateOffset } from './utils.js';

// Saturday is the reporting day for the Saturday–Friday period that just ended.
export function defaultReportWeek(asOf = today()) {
  const saturday = new Date(`${asOf}T12:00:00Z`).getUTCDay() === 6;
  return dlWeek(saturday ? dateOffset(-1, asOf) : asOf);
}

export function weeklyWork(entries = [], tasks = [], {week, asOf = today()} = {}) {
  const period = dlWeek(week || defaultReportWeek(asOf).start);
  const within = date => Boolean(date && date >= period.start && date <= period.end && date <= asOf);
  const activities = completedActivities(entries, {week:period.start, asOf});
  const cases = entries.filter(entry => entry.module === 'relations' && relationSection(entry) === 'cases' && within(entry.date));
  const completedTasks = tasks.filter(task => task.status === 'done' && within(task.completedAt));
  const work = tasks.filter(task => within(task.dueDate) || (task.status === 'done' && within(task.completedAt)));
  const rows = [
    ...cases.map(entry => ({id:entry.id, kind:'case', title:entry.title, owner:entry.owner, date:entry.date, status:entry.status, type:entry.type})),
    ...work.map(task => ({id:task.id, kind:'task', title:task.title, owner:task.owner, date:task.status === 'done' && within(task.completedAt) ? task.completedAt : task.dueDate, status:task.status, category:task.category})),
  ].sort((a,b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return {...period, activities, cases, completedTasks, rows};
}

// Only snapshots actually dated inside the report week are eligible. Never label
// an undated/cumulative IDL summary as hires during this week.
export function weeklySnapshots(records = [], {start, end}, asOf = today()) {
  const eligible = records.filter(row => row.rowType === 'snapshot' && !row.isDetail && row.date >= start && row.date <= end && row.date <= asOf);
  const date = eligible.map(row => row.date).sort().at(-1) || null;
  return {date, rows:eligible.filter(row => row.date === date)};
}

export function dashboardReport(sync, entries, tasks, {week, asOf = today()} = {}) {
  const work = weeklyWork(entries, tasks, {week, asOf});
  const dlState = sync.get('dl');
  const dlRecords = dlState.data?.records || [];
  const dl = dlState.data?.layout === 'dl-weekly'
    ? dlWeeklyReport(dlRecords, {week:work.start, asOf}) : null;
  const idl = weeklySnapshots(sync.get('idl').data?.records, work, asOf);
  const dates = [asOf, dateOffset(-7, work.start), work.start,
    ...dlRecords.map(row => row.date), ...(sync.get('idl').data?.records || []).map(row => row.date),
    ...entries.flatMap(entry => [entry.date,entry.completionDate]),
    ...tasks.flatMap(task => [task.dueDate,task.completedAt]),
  ].filter(date => typeof date === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(date) && date <= asOf);
  const weeks = [...new Set([defaultReportWeek(asOf).start, ...dates.map(date => dlWeek(date).start)])].sort().reverse();
  return {...work, dl, idl, weeks};
}
