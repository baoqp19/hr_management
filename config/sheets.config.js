export const manpowerSheetId = '1yEd4cPF_VFZ9ilAwrGkRWxYCkr_o4N6LNKdgN_0leaU';
// SERVER ONLY. Adjust names after reviewing the actual source and business definitions.

const channelFields = Object.fromEntries([
  ['directHires', '直招'], ['dispatchHires', '派遣'], ['laborHires', '劳务'],
].map(([field, column]) => [field, { type: 'number', column: [column], optional: true }]));
const fields = {
  ...channelFields,
  group: { type: 'text', column: ['组别', 'Nhóm', 'Group', 'BU'] },
  date: { type: 'date', column: ['日期', 'Ngày', 'Date'] },
  week: { type: 'text', column: ['周次', 'Tuần', 'Week'] },
  rowType: { type: 'text', optional: true, column: ['数据类型', 'Loại dòng', 'Row type'] },
  budget: { type: 'number', column: ['编制', 'Biên chế', 'Budget'] },
  active: { type: 'number', column: ['在职', 'Tại chức', 'Active'] },
  demand: { type: 'number', column: ['招聘需求', '本周招聘需求', 'Nhu cầu tuyển dụng', 'Demand'] },
  newHires: { type: 'number', column: ['每日新招聘人数', 'Tuyển mới', 'New hires'] },
  hired: { type: 'number', column: ['已招聘', 'Đã tuyển', 'Hired'] },
  pending: { type: 'number', column: ['待招聘', 'Đợi tuyển', 'Pending'] },
  achievement: { type: 'percent', column: ['达成率', 'Tỷ lệ đạt', 'Achievement'] },
};

// HR.xlsx, first worksheet: requisitions with merged BU/department cells.
const idlDetailFields = {
  ...channelFields,
  group: fields.group,
  department: { type: 'text', column: ['部门'], optional: true },
  section: { type: 'text', column: ['课别'], optional: true },
  position: { type: 'text', column: ['岗位'], optional: true },
  grade: { type: 'text', column: ['职级'], optional: true },
  demand: { type: 'number', column: ['招募需求'] },
  processing: { type: 'number', column: ['流程中'] },
  hired: { type: 'number', column: ['已入职'] },
  pending: { type: 'number', column: ['待招募'] },
  achievement: { type: 'percent', column: ['招募达成率'] },
  requisition: { type: 'text', column: ['增补单号'], optional: true },
  startDate: { type: 'date', column: ['开始日期'], optional: true },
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
  const moduleFields = module === 'dl'
    ? ['group', 'date', 'week', 'rowType', 'budget', 'active', 'demand', 'newHires']
    : ['group', 'date', 'rowType', 'budget', 'active', 'demand', 'hired', 'pending', 'achievement', ...Object.keys(channelFields)];
  return {
    ...base,
    dlCrosstab: module === 'dl',
    // The source's month/day headings and Sat–Fri labels refer to this report year.
    reportYear: Number(env.DL_REPORT_YEAR || 2026),
    // Confirmed by Bảo: this source's numeric 2.019 in BU3 编制 means 2,019 people.
    dlBudgetCorrections: { BU3: { '2.019': 2019 }, 'S项目': { '2.019': 2019 }, 'S专案': { '2.019': 2019 } },
    // Verified IDL achievement cells use Google Sheets PERCENT formatting.
    // UNFORMATTED_VALUE returns those cells as fractions (0.8 means 80%).
    percentScale: module === 'idl' ? 'fraction' : base.percentScale,
    spreadsheetId: env[`${prefix}_SPREADSHEET_ID`] || (module === 'dl' ? manpowerSheetId : undefined),
    sheetName: module === 'dl' && (!env.DL_SHEET_NAME || env.DL_SHEET_NAME === 'DL') ? '人力' : env[`${prefix}_SHEET_NAME`] || prefix,
    range: module === 'dl' && (!env.DL_SHEET_RANGE || env.DL_SHEET_RANGE === 'A1:Z2000') ? 'A1:ZZ2000' : env[`${prefix}_SHEET_RANGE`] || 'A1:Z2000',
    // The configured DL source has one module-wide scope and no group column.
    // This is a scope label only; source values are never summed or calculated.
    defaultGroup: module === 'dl' ? 'DL' : null,
    detailFields: module === 'idl' ? idlDetailFields : null,
    fields: Object.fromEntries(moduleFields.map(name => [name, { ...fields[name], ...(module === 'idl' && name === 'date' ? { optional: true } : {}) }])),
  };
}

