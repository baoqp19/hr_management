import { staffingGroups, staffingFields } from '../data/staffing-history.js';

export function validStaffingDate(value) {
  return typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function validateStaffingPeriod(input, { remote = false } = {}) {
  if (!input || !['month','week'].includes(input.type) || !validStaffingDate(input.startDate)
    || (input.type === 'month' && !input.startDate.endsWith('-01'))
    || input.id !== `${input.type}-${input.startDate}`) throw new Error('INVALID_STAFFING');
  const groups = {};
  for (const { id } of staffingGroups) {
    const row = input.groups?.[id] ?? (remote ? {} : null);
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('INVALID_STAFFING');
    groups[id] = {};
    for (const field of staffingFields) {
      const value = row[field] ?? null;
      if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > 1000000)) throw new Error('INVALID_STAFFING');
      groups[id][field] = value;
    }
  }
  if (!Object.values(groups).some(row => Object.values(row).some(value => value !== null))) throw new Error('INVALID_STAFFING');
  const revision = input.revision ?? null;
  if (revision !== null && (typeof revision !== 'string' || !/^[\w-]{1,80}$/.test(revision))) throw new Error('INVALID_STAFFING');
  if (remote && (!revision || typeof input.updatedAt !== 'string' || !Number.isFinite(Date.parse(input.updatedAt)))) throw new Error('INVALID_STAFFING');
  return { id: input.id, type: input.type, startDate: input.startDate, groups, revision, ...(remote ? { updatedAt: input.updatedAt } : {}) };
}

export function validateStaffingList(value) {
  if (value === null) return [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_STAFFING');
  const result = Object.entries(value).map(([id, period]) => {
    if (period?.id !== id) throw new Error('INVALID_STAFFING');
    return validateStaffingPeriod(period, { remote: true });
  });
  return result.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.type.localeCompare(b.type));
}

export function staffingRates(row) {
  const divide = (value, total) => typeof value === 'number' && typeof total === 'number' && total > 0 ? value / total : null;
  return { cn: divide(row?.cnAssigned, row?.cnBudget), vn: divide(row?.vnActive, row?.vnBudget) };
}

export function latestStaffingRates(periods, groupId, throughDate) {
  const latest = { cn: { value: null, period: null }, vn: { value: null, period: null } };
  const newestFirst = periods.filter(period => !throughDate || period.startDate <= throughDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  for (const period of newestFirst) {
    const rates = staffingRates(period.groups[groupId]);
    for (const field of ['cn', 'vn']) {
      if (latest[field].period === null && rates[field] !== null) {
        latest[field] = { value: rates[field], period };
      }
    }
    if (latest.cn.period && latest.vn.period) break;
  }
  return latest;
}

export function staffingRatio(row) {
  if (typeof row?.ratio === 'number') return row.ratio;
  return typeof row?.vnActive === 'number' && typeof row?.cnAssigned === 'number' && row.cnAssigned > 0 ? row.vnActive / row.cnAssigned : null;
}

export function previousStaffingWeek(periods, period) {
  if(period.type!=='week')return null;
  const date=new Date(`${period.startDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()-7);
  const previous=date.toISOString().slice(0,10);
  return periods.find(item=>item.type==='week'&&item.startDate===previous)??null;
}

export function localizationMetrics(row={}) {
  return {cnTotal:typeof row.cnAssigned==='number'&&typeof row.cnTravel==='number'?row.cnAssigned+row.cnTravel:null,cnAssigned:row.cnAssigned??null,cnTravel:row.cnTravel??null,vnActive:row.vnActive??null};
}
