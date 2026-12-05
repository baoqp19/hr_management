export function turnoverRate(row) {
  if (!row || !Number.isSafeInteger(row.active) || !Number.isSafeInteger(row.resignations) || row.active<0 || row.resignations<0) return null;
  const denominator=row.active+row.resignations;
  return denominator>0 ? row.resignations/denominator : null;
}

export function validateIDLTurnover(data) {
  if (data?.error==='TURNOVER_SOURCE_UNAVAILABLE' && !data.records) return data;
  if (!data || !Number.isFinite(Date.parse(data.syncedAt)) || !Array.isArray(data.records)
      || !Array.isArray(data.warnings) || data.warnings.some(warning=>!['INVALID_TURNOVER_VALUE','INCOMPLETE_TURNOVER_PERIOD'].includes(warning))) throw new Error('INVALID_TURNOVER_RESPONSE');
  if (data.period===null && data.records.length===0) return data;
  if (!/^WK(?:0?[1-9]|[1-4]\d|5[0-3])$/.test(data.period) || data.records.length!==4) throw new Error('INVALID_TURNOVER_RESPONSE');
  const groups=new Set();
  for (const row of data.records) {
    if (!['BU1','BU3','周边','合计'].includes(row?.group) || groups.has(row.group) || row.isTotal!==(row.group==='合计')) throw new Error('INVALID_TURNOVER_RESPONSE');
    groups.add(row.group);
    for (const key of ['active','resignations']) if (row[key]!==null && (!Number.isSafeInteger(row[key]) || row[key]<0 || row[key]>1000000)) throw new Error('INVALID_TURNOVER_RESPONSE');
  }
  return data;
}
