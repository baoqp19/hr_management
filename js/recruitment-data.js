// Values are used as supplied. No recruitment formulas or implicit summation.
export function filterRecords(records = [], { group = '', from = '', to = '' } = {}) {
  return records.filter(row => (!group || row.group === group) && (!from || ((row.startDate || row.date) && (row.startDate || row.date) >= from)) && (!to || ((row.startDate || row.date) && (row.startDate || row.date) <= to)));
}
export function latestSnapshots(records = []) {
  const snapshots = records.filter(row => row.rowType === 'snapshot' && !row.isDetail);
  const dates = snapshots.map(row => row.date).filter(Boolean).sort();
  const latest = dates.at(-1);
  return latest ? snapshots.filter(row => row.date === latest) : snapshots;
}
export function sourceSummary(records = []) {
  const rows = latestSnapshots(records);
  const totals = rows.filter(row => row.isTotal);
  if (!totals.length && records.some(row => row.isDetail) && new Set(records.map(row => row.group)).size > 1) return null;
  // Multiple total rows at the same scope are ambiguous; never arbitrarily pick or sum them.
  return totals.length === 1 ? totals[0] : rows.length === 1 ? rows[0] : null;
}
export function groupSnapshots(records = []) { return latestSnapshots(records).filter(row => !row.isTotal); }
export function timeSeries(records, type, field, { snapshotFallback = false } = {}) {
  let rows = records.filter(row => row.rowType === type);
  // A dated snapshot can supply its explicit daily value without inventing rows or totals.
  if (!rows.length && type === 'daily' && snapshotFallback) rows = records.filter(row => row.rowType === 'snapshot' && row.date);
  const labels = [...new Set(rows.map(row => row.date || row.week).filter(Boolean))].sort();
  return { labels, values: labels.map(label => {
    const items = rows.filter(row => (row.date || row.week) === label);
    const totals = items.filter(row => row.isTotal);
    const row = totals.length === 1 ? totals[0] : items.length === 1 ? items[0] : null;
    return row?.[field] ?? null;
  }) };
}
