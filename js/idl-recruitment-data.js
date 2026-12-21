import { filterRecords, sourceSummary } from './recruitment-data.js';

export function recruitmentMonthEnd(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return null;
  const [year, number] = month.split('-').map(Number);
  if (year < 1900 || year > 2100) return null;
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

function validDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(`${date}T00:00:00Z`))
    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}

function cumulativeSummary(rows, group, cutoff, isTotal = false) {
  const result = { group, date: cutoff, rowType: 'snapshot', isTotal };
  for (const field of ['demand', 'processing', 'hired', 'pending', 'directHires', 'dispatchHires', 'laborHires']) {
    result[field] = rows.every(row => typeof row[field] === 'number' && Number.isFinite(row[field]) && row[field] >= 0)
      ? rows.reduce((sum, row) => sum + row[field], 0) : null;
  }
  result.achievement = result.demand > 0 && result.hired !== null ? result.hired / result.demand : null;
  return result;
}

// A month selects requests opened through its final day. Counts are their current
// source values, not a reconstruction of hires or vacancies at that historical date.
export function idlMonthContext(data, { month = '', group = '' } = {}) {
  const cutoff = recruitmentMonthEnd(month);
  if (!cutoff || !data) return null;
  if (data.layout !== 'idl-detail') {
    const records = filterRecords(data.records, { group, to: cutoff });
    return { records, summary: sourceSummary(records), cutoff, undated: 0, cumulative: false };
  }
  const details = data.records.filter(row => row.isDetail && !row.isTotal && !row.isSubtotal && (!group || row.group === group));
  const records = details.filter(row => validDate(row.startDate) && row.startDate <= cutoff);
  const groups = [...new Set(records.map(row => row.group))].map(name => cumulativeSummary(records.filter(row => row.group === name), name, cutoff));
  const summary = cumulativeSummary(records, group || '合计', cutoff, true);
  return {
    records: [...records, ...groups, summary], summary, cutoff, cumulative: true,
    undated: details.filter(row => !validDate(row.startDate)).length,
  };
}

export function idlTrend(data, month, group = '') {
  const [year, index] = month.split('-').map(Number);
  return [-2, -1, 0].map(offset => {
    const key = new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
    const context = idlMonthContext(data, { month:key, group });
    const summary = context?.summary;
    const available = context?.cumulative ? context.records.some(row => row.isDetail) : summary?.date?.startsWith(key);
    return { month:key, demand:available ? summary.demand : null, hired:available ? summary.hired : null,
      achievement:available ? summary.achievement : null };
  });
}
