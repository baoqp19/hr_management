export function turnoverRate(row) {
  if (!row || !Number.isSafeInteger(row.active) || !Number.isSafeInteger(row.resignations) || row.active<0 || row.resignations<0) return null;
  const denominator=row.active+row.resignations;
  return denominator>0 ? row.resignations/denominator : null;
}
