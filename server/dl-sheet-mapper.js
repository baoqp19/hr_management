import { parseDate, parseNumber } from './data-mapper.js';
import { legacyGroups, dlMetrics, sumDL, dlRate } from '../js/dl-weekly-data.js';

const clean = value => String(value ?? '').normalize('NFKC').trim();
const groupLabel = value => clean(value).toUpperCase().replace(/\s/g, '');
const channels = ['直招', '派遣', '劳务'];
const detailMetrics = new Set(['编制','在职','需求','入职','放弃','实际入职','实际','总实际入职','离职']);
// Weekly hires use the source's actual arrivals: BU1 labels the row 实际入职,
// while BU3 labels it 实际. Raw 入职 and 放弃 are not hiring totals.
const metricFields = { '编制': 'budget', '在职': 'active', '需求': 'demand', '实际入职': 'newHires', '实际': 'newHires', '离职': 'resignations' };

export function isDLCrosstab(values, config) {
  const header = values?.[(config.headerRow || 1) - 1];
  return config.dlCrosstab && ['部门','BU'].includes(groupLabel(header?.[0])) && clean(header?.[1]) === '日期';
}

export function mapDLCrosstab(values, config) {
  const headerRow = (config.headerRow || 1) - 1;
  const headers = values[headerRow];
  const columns = [];
  const warnings = new Set();
  let year = config.reportYear;
  let previousMonth;
  if (!Number.isInteger(year) || year < 2000 || year > 2099) throw new Error('INVALID_DL_REPORT_YEAR');
  for (let index = 2; index < headers.length; index++) {
    const raw = headers[index];
    if (!clean(raw)) continue;
    const parts = /^(\d{1,2})月(\d{1,2})日?$/.exec(clean(raw));
    let date;
    if (parts) {
      const month = Number(parts[1]);
      if (previousMonth === 12 && month === 1) year++;
      date = parseDate(`${year}-${month}-${parts[2]}`, config);
      previousMonth = month;
    } else {
      date = parseDate(raw, config);
      if (date) { year = Number(date.slice(0, 4)); previousMonth = Number(date.slice(5, 7)); }
    }
    if (!date) { warnings.add('INVALID_date'); continue; }
    if (columns.some(column => column.date === date)) throw new Error('AMBIGUOUS_DL_DATE');
    const weekday = clean(values[headerRow + 2]?.[index]).toLowerCase();
    const expected = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${date}T12:00:00Z`).getUTCDay()];
    if (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].includes(weekday) && weekday !== expected) throw new Error('INVALID_DL_REPORT_YEAR');
    columns.push({ index, date });
  }
  if (!columns.length) throw new Error('MISSING_DL_DATE_COLUMNS');
  const body = values.slice(headerRow + 3);
  const names = body.map(row => clean(row?.[0])).filter(name => name && !config.totalLabels.includes(name) && name !== '小计');
  const legacy = groupLabel(headers[0]) === 'BU' && names.every(name => legacyGroups.includes(groupLabel(name)));
  const dlGroups = legacy ? legacyGroups : [...new Set(names)];
  const groups = new Map(dlGroups.map(group => [group, new Map()]));
  // Keep source totals, decimals and blanks separate from corrected weekly KPIs.
  const detail = { columns: columns.map(({index,date}) => {
    const week = clean(values[headerRow+1]?.[index]);
    const day = clean(values[headerRow+2]?.[index]);
    return {date, week:/^WK\d{1,2}$/i.test(week)?week:'', day:/^(Sat|Sun|Mon|Tue|Wed|Thu|Fri)$/i.test(day)?day:''};
  }), blocks: [] };
  let group, block;
  for (const row of body) {
    if (!row?.some(cell => clean(cell))) { group = null; block = null; continue; }
    if (clean(row[0])) {
      group = legacy ? groupLabel(row[0]) : clean(row[0]);
      const total = config.totalLabels.includes(clean(row[0])) || group === '小计';
      block = groups.has(group) || total ? {group, total, rows:[]} : null;
    }
    const metric = clean(row[1]);
    const channel = clean(row[2]) === '派驻' ? '派遣' : clean(row[2]);
    const hireChannel = channels.includes(channel) && (!metric || metric === '实际入职');
    if (block && (detailMetrics.has(metric) || hireChannel)) {
      if (!block.rows.length) detail.blocks.push(block);
      block.rows.push({
        metric:metric || '实际入职', channel:hireChannel ? clean(row[2]) : '',
        values:columns.map(({index}) => parseNumber(row[index], config))
      });
    }
    if (!groups.has(group)) continue;
    const field = hireChannel
      ? channel : metric === '总实际入职' ? 'actualTotal' : metricFields[metric];
    if (!field) continue;
    const fields = groups.get(group);
    if (fields.has(field)) throw new Error('AMBIGUOUS_DL_METRIC');
    fields.set(field, columns.map(({ index }) => {
      let value = parseNumber(row[index], config);
      if (field === 'budget' && value !== null) value = config.dlBudgetCorrections?.[group]?.[String(value)] ?? value;
      if (value !== null && !Number.isSafeInteger(value)) value = null;
      if (clean(row[index]) && value === null) warnings.add(`INVALID_${field}`);
      return value;
    }));
  }
  for (const fields of groups.values()) {
    if (!fields.has('actualTotal') && !channels.some(key => fields.has(key))) continue;
    fields.set('newHires', columns.map((_, i) => {
      // Older dates have only channel entries. Never add them to the daily total.
      const counts = channels.map(key => fields.get(key)?.[i]).filter(Number.isFinite);
      return fields.get('actualTotal')?.[i] ?? fields.get('newHires')?.[i] ?? sumDL(counts);
    }));
  }
  const records = [];
  for (const [offset, { date }] of columns.entries()) {
    const rows = dlGroups.map(group => {
      const fields = groups.get(group);
      const row = { group, date, rowType: 'snapshot', isTotal: false };
      for (const field of dlMetrics) row[field] = fields.get(field)?.[offset] ?? null;
      row.directHires = fields.get('直招')?.[offset] ?? null;
      row.dispatchHires = fields.get('派遣')?.[offset] ?? null;
      row.laborHires = fields.get('劳务')?.[offset] ?? null;
      row.achievement = dlRate(row.active, row.budget);
      return row;
    });
    const total = { group: '合计', date, rowType: 'snapshot', isTotal: true };
    for (const field of dlMetrics) total[field] = sumDL(rows.map(row => row[field]));
    total.achievement = dlRate(total.active, total.budget);
    records.push(...rows, total);
  }
  for (const fields of groups.values()) for (const field of dlMetrics) if (!fields.has(field)) warnings.add(`UNMAPPED_${field}`);
  return { layout: 'dl-weekly', records, detail, warnings: [...warnings] };
}
