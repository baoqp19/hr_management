// SERVER ONLY. Adjust names after reviewing the actual source and business definitions.

const fields = {
  group: { type: 'text', column: ['组别', 'Nhóm', 'Group'] },
  date: { type: 'date', column: ['日期', 'Ngày', 'Date'] },
  week: { type: 'text', column: ['周次', 'Tuần', 'Week'] },
  rowType: { type: 'text', column: ['数据类型', 'Loại dòng', 'Row type'] },
  budget: { type: 'number', column: ['编制', 'Biên chế', 'Budget'] },
  active: { type: 'number', column: ['在职', 'Tại chức', 'Active'] },
  demand: { type: 'number', column: ['招聘需求', '本周招聘需求', 'Nhu cầu tuyển dụng', 'Demand'] },
  newHires: { type: 'number', column: ['每日新招聘人数', 'Tuyển mới', 'New hires'] },
  hired: { type: 'number', column: ['已招聘', 'Đã tuyển', 'Hired'] },
  pending: { type: 'number', column: ['待招聘', 'Đợi tuyển', 'Pending'] },
  achievement: { type: 'percent', column: ['达成率', 'Tỷ lệ đạt', 'Achievement'] },
};


const base = {
  headerRow: 1, // Relative to the first row returned by the configured range.
  dateOrder: 'DMY',
  decimalSeparator: '.',
  groupingSeparator: ',',
  percentScale: 'percent', // Bare 80 => 80%; use 'fraction' for bare 0.8 => 80%.
  totalLabels: ['合计', '总计', 'IDL 合计', 'DL 合计', 'Tổng IDL', 'Tổng DL', 'Total'],
  rowTypes: { snapshot: ['snapshot', '汇总'], daily: ['daily', '每日'], weekly: ['weekly', '每周'] },
  fields,
};
export function getSheetConfig(module, env = process.env) {
  if (!['dl', 'idl'].includes(module)) throw new Error('Unknown recruitment module');
  const prefix = module.toUpperCase();
  return {
    ...base,
    spreadsheetId: env[`${prefix}_SPREADSHEET_ID`],
    sheetName: env[`${prefix}_SHEET_NAME`] || prefix,
    range: env[`${prefix}_SHEET_RANGE`] || 'A1:Z2000',
    // Override fields per module here if DL/IDL use different headers.
    fields: { ...fields },
  };
}

