import { isDLCrosstab, mapDLCrosstab } from './dl-sheet-mapper.js';
const clean = value => String(value ?? '').normalize('NFKC').trim();
const normalize = value => clean(value).toLocaleLowerCase();
export function parseNumber(value, config = {}) {
  if (value === null || value === undefined || clean(value) === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  let text = clean(value);
  if (config.groupingSeparator && text.includes(config.groupingSeparator)) {
    const integer = text.split(config.decimalSeparator || '.')[0];
    const groups = integer.split(config.groupingSeparator);
    if (!/^\+?\d{1,3}$/.test(groups[0]) || groups.slice(1).some(group => !/^\d{3}$/.test(group))) return null;
    text = text.split(config.groupingSeparator).join('');
  }
  if (config.decimalSeparator && config.decimalSeparator !== '.') text = text.replace(config.decimalSeparator, '.');
  if (!/^\+?\d+(\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}
export function parsePercent(value, config = {}) {
  const text = clean(value);
  const explicit = text.endsWith('%');
  const number = parseNumber(explicit ? text.slice(0, -1) : value, config);
  if (number === null) return null;
  return explicit || config.percentScale !== 'fraction' ? number / 100 : number;
}
export function parseDate(value, config = {}) {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (value < 1 || value > 100000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  const text = clean(value);
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
  let y, m, d;
  if (match) [, y, m, d] = match.map(Number);
  else {
    match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
    if (!match) return null;
    y = Number(match[3]);
    [d, m] = config.dateOrder === 'MDY' ? [Number(match[2]), Number(match[1])] : [Number(match[1]), Number(match[2])];
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}
export function mapSheet(values, config) {
  if (isDLCrosstab(values, config)) return mapDLCrosstab(values, config);
  const headers = values?.[(config.headerRow || 1) - 1]?.map(normalize) || [];
  if (config.detailFields && headers.includes(normalize('招募需求'))) return mapIDLDetails(values, config, headers);
  return mapFlatSheet(values, config);
}
function mapFlatSheet(values, config) {
  if (!Array.isArray(values) || !values.length) return { records: [], warnings: ['EMPTY_SHEET'] };
  const headers = values[(config.headerRow || 1) - 1]?.map(normalize) || [];
  if (!headers.length) throw new Error('INVALID_HEADER_ROW');
  const indexes = {};
  for (const [field, spec] of Object.entries(config.fields)) {
    const aliases = (Array.isArray(spec.column) ? spec.column : [spec.column]).map(normalize);
    const matches = headers.flatMap((header, index) => aliases.includes(header) ? [index] : []);
    if (matches.length > 1) throw new Error('AMBIGUOUS_COLUMN_MAPPING');
    indexes[field] = matches[0] ?? -1;
  }
  if (indexes.group < 0 && !clean(config.defaultGroup)) throw new Error('MISSING_GROUP_COLUMN');
  if (!Object.entries(config.fields).some(([field, spec]) => ['number', 'percent'].includes(spec.type) && indexes[field] >= 0)) throw new Error('MISSING_METRIC_COLUMNS');
  const warnings = new Set();
  for (const [field, index] of Object.entries(indexes)) {
    if (index < 0 && !config.fields[field].optional && !(field === 'group' && clean(config.defaultGroup))) warnings.add(`UNMAPPED_${field}`);
  }
  const records = [];
  for (const row of values.slice(config.headerRow || 1)) {
    if (!row?.some(cell => clean(cell))) continue;
    const record = {};
    for (const [field, spec] of Object.entries(config.fields)) {
      const raw = indexes[field] < 0 ? null : row[indexes[field]];
      record[field] = spec.type === 'number' ? parseNumber(raw, config)
        : spec.type === 'percent' ? parsePercent(raw, config)
          : spec.type === 'date' ? parseDate(raw, config) : clean(raw) || null;
      if (clean(raw) && record[field] === null) warnings.add(`INVALID_${field}`);
    }
    if (indexes.group < 0) record.group = clean(config.defaultGroup);
    if (!record.group) { warnings.add('ROW_WITHOUT_GROUP'); continue; }
    record.isTotal = config.totalLabels.map(normalize).includes(normalize(record.group));
    const rawType = normalize(record.rowType);
    record.rowType = rawType ? Object.entries(config.rowTypes).find(([, labels]) => labels.map(normalize).includes(rawType))?.[0] : 'snapshot';
    if (!record.rowType) { warnings.add('UNKNOWN_ROW_TYPE'); continue; }
    records.push(record);
  }
  return { records, warnings: [...warnings] };
}

function mapIDLDetails(values, config, headers) {
  const detailConfig = { ...config, headerRow: 1, fields: config.detailFields, defaultGroup: null };
  const index = field => headers.findIndex(header => {
    const column = detailConfig.fields[field].column;
    return (Array.isArray(column) ? column : [column]).map(normalize).includes(header);
  });
  const groupIndex = index('group');
  // Run schema validation even when the sheet has no data rows.
  const schema = mapFlatSheet([values[(config.headerRow || 1) - 1]], detailConfig);
  const warnings = new Set(schema.warnings);
  const records = [];
  const hierarchy = ['group', 'department', 'section', 'position', 'grade'];
  const inherited = {};
  for (const source of values.slice(config.headerRow || 1)) {
    if (!source?.some(cell => clean(cell))) { for (const field of hierarchy) delete inherited[field]; continue; }
    const row = [...source];
    const label = clean(row[groupIndex]);
    const isSubtotal = ['小计', 'Subtotal'].map(normalize).includes(normalize(label));
    const isTotal = config.totalLabels.map(normalize).includes(normalize(label));
    if (isSubtotal) {
      if (!inherited.group) { warnings.add('ROW_WITHOUT_GROUP'); continue; }
      row[groupIndex] = inherited.group;
    } else if (!isTotal) {
      for (const [level, field] of hierarchy.entries()) {
        const column = index(field);
        if (column < 0) continue;
        const value = clean(row[column]);
        if (value) {
          // A new parent cannot inherit labels from the preceding department/BU.
          // Position and grade can merge independently across multiple requests.
          if (level < 3 && inherited[field] !== value) for (const child of hierarchy.slice(level + 1)) delete inherited[child];
          inherited[field] = value;
        } else if (inherited[field]) row[column] = inherited[field];
      }
    }
    const startIndex = index('startDate');
    if (startIndex >= 0 && /^\d{4}\/\/\d{1,2}\/\d{1,2}$/.test(clean(row[startIndex]))) row[startIndex] = clean(row[startIndex]).replace('//', '/');
    const mapped = mapFlatSheet([values[(config.headerRow || 1) - 1], row], detailConfig);
    for (const warning of mapped.warnings) warnings.add(warning);
    if (mapped.records[0]) records.push({ ...mapped.records[0], date: null, isSubtotal, isDetail: !isSubtotal && !isTotal });
    if (isSubtotal || isTotal) for (const field of hierarchy) delete inherited[field];
  }
  return { layout: 'idl-detail', records, warnings: [...warnings] };
}
