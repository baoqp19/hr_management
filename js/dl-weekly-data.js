import { today, dateOffset } from './utils.js';

export const legacyGroups = ['BU1', 'BU3'];
export const dlMetrics = ['budget', 'active', 'demand', 'newHires', 'resignations'];
// The sheet mapper normalizes 派驻 to 派遣. Report dispatch and labor hires together.
const channelGroups = [['直招',['directHires']], ['劳务',['dispatchHires','laborHires']]];
const channelFields = channelGroups.flatMap(([,fields])=>fields);
const supplied = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const sumDL = values => values.length && values.every(supplied) ? values.reduce((sum, value) => sum + value, 0) : null;
export const dlRate = (active, budget) => supplied(active) && supplied(budget) && budget > 0 ? active / budget : null;
export const dlPending = row => supplied(row?.demand) && supplied(row?.newHires) ? Math.max(0,row.demand-row.newHires) : null;

// A reporting week always starts on Saturday and ends on Friday, including year boundaries.
export function dlWeek(date) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  const start = dateOffset(-((day + 1) % 7), date);
  return { start, end: dateOffset(6, start) };
}

export function dlWeeklyReport(records = [], { week = '', group = '', asOf = today() } = {}) {
  const departments = [...new Set(records.filter(row => row.rowType === 'snapshot' && !row.isTotal && row.group && row.group !== '合计').map(row => row.group))];
  const dlGroups = departments.length && departments.every(name => legacyGroups.includes(name)) ? legacyGroups : departments;
  const daily = records.filter(row => row.rowType === 'snapshot' && dlGroups.includes(row.group) && row.date && row.date <= asOf);
  const latest = daily.filter(row => supplied(row.active)).map(row => row.date).sort().at(-1);
  const current = dlWeek(asOf);
  const hasCurrentPlan = records.some(row => !row.isTotal && row.date >= current.start && row.date <= current.end &&
    (supplied(row.demand) || channelFields.some(key => supplied(row[key]))));
  const selected = dlWeek(week || (hasCurrentPlan ? asOf : latest) || asOf);
  const dates = Array.from({ length: 7 }, (_, index) => dateOffset(index, selected.start));
  const rows = daily.filter(row => row.date >= selected.start && row.date <= selected.end);
  // Plans include all seven days. Observed hires still stop at asOf.
  const plan = records.filter(row => row.rowType === 'snapshot' && !row.isTotal &&
    row.date >= selected.start && row.date <= selected.end && supplied(row.demand));
  // The headcount fallback can show an older week. Never reuse its hires for this week's breakdown.
  const channelWeek = week ? selected : current;
  const weekHires = daily.filter(row => row.date >= channelWeek.start && row.date <= channelWeek.end && !row.isTotal);
  const channelRows = weekHires.filter(row => !group || row.group === group);
  const channels = channelGroups.map(([label,fields]) => ({
    label, count: sumDL(channelRows.flatMap(row => fields.map(key=>row[key])).filter(supplied)),
  }));
  const channelTotal = sumDL(channels.map(item => item.count).filter(supplied));
  for (const item of channels) item.share = channelTotal > 0 && supplied(item.count) ? item.count / channelTotal : null;
  const byDate = (bu, date) => rows.find(row => row.group === bu && row.date === date);
  const snapshotDate = dates.filter(date => dlGroups.every(bu => supplied(byDate(bu, date)?.active))).at(-1)
    || dates.filter(date => rows.some(row => row.date === date && supplied(row.active))).at(-1) || null;
  const summarize = bu => {
    const snapshot = byDate(bu, snapshotDate);
    const summary = { group: bu, date: snapshotDate, budget: snapshot?.budget ?? null, active: snapshot?.active ?? null };
    summary.achievement = dlRate(summary.active, summary.budget);
    for (const field of ['demand', 'newHires', 'resignations']) {
      const values = field === 'demand' ? plan.filter(row => row.group === bu).map(row => row.demand)
        : dates.map(date => byDate(bu, date)?.[field]).filter(supplied);
      summary[field] = sumDL(values);
      summary[`${field}Days`] = values.length;
    }
    summary.channelHires = sumDL(weekHires.filter(row => row.group === bu)
      .flatMap(row => channelFields.map(key => row[key])).filter(supplied));
    summary.recruitmentRate = dlRate(summary.channelHires,summary.demand);
    summary.pending=dlPending(summary);
    return summary;
  };
  const groups = dlGroups.map(summarize);
  const total = { group: '合计', date: snapshotDate, isTotal: true };
  for (const field of ['budget', 'active', 'demand', 'newHires', 'resignations']) total[field] = sumDL(groups.map(row => row[field]));
  total.channelHires = sumDL(groups.map(row => row.channelHires).filter(supplied));
  total.recruitmentRate = dlRate(total.channelHires,total.demand);
  total.pending=dlPending(total);
  for (const field of ['newHires', 'resignations']) total[`${field}Days`] = dates.filter(date => dlGroups.every(bu => supplied(byDate(bu, date)?.[field]))).length;
  total.achievement = dlRate(total.active, total.budget);
  const selectedGroups = group ? [group] : dlGroups;
  const series = field => dates.map(date => {
    if (date > asOf) return null;
    return sumDL(selectedGroups.map(bu => byDate(bu, date)?.[field]));
  });
  const weeks = [...new Set([current.start, ...daily.map(row => dlWeek(row.date).start)])].sort().reverse();
  return { ...selected, current, weeks, dates, snapshotDate, channels, departments: dlGroups, groups: group ? groups.filter(row => row.group === group) : groups,
    summary: groups.find(row => row.group === group) || total, total, newHires: series('newHires'), resignations: series('resignations') };
}
