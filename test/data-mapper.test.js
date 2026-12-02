import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapSheet, parseNumber, parsePercent, parseDate } from '../server/data-mapper.js';
import { getSheetConfig } from '../config/sheets.config.js';
import { sourceSummary, timeSeries } from '../js/recruitment-data.js';
const config = getSheetConfig('idl', {});
test('maps reordered Chinese, Vietnamese and English columns without exposing unknown fields', () => {
  const data = mapSheet([
    ['Private salary', 'Tỷ lệ đạt', 'Nhóm', '在职', 'Date', '编制'],
    ['secret', '70%', 'BU1', '204', '02/12/2026', 220],
    ['', .6957, 'IDL 合计', 450, 46358, 490],
    [],
  ], { ...config, percentScale: 'fraction' });
  assert.equal(data.records.length, 2);
  assert.equal(data.records[0].achievement, .7);
  assert.equal(data.records[0].date, '2026-12-02');
  assert.equal(data.records[1].date, '2026-12-02');
  assert.equal(data.records[1].isTotal, true);
  assert.equal(data.records[1].achievement, .6957);
  assert.equal(JSON.stringify(data).includes('secret'), false);
});
test('missing/invalid cells remain null rather than zero; legitimate zero remains zero', () => {
  const data = mapSheet([['Group', 'Budget', 'Active', 'Achievement'], ['BU1', '', 0, 'bad'], ['BU3', 'invalid', null, '']], config);
  assert.equal(data.records[0].budget, null);
  assert.equal(data.records[0].active, 0);
  assert.equal(data.records[0].achievement, null);
  assert.equal(data.records[1].budget, null);
  assert.ok(data.warnings.includes('INVALID_budget'));
});
test('rejects ambiguous mappings and missing group or metrics', () => {
  assert.throws(() => mapSheet([['Group', '组别', 'Budget']], config), /AMBIGUOUS/);
  assert.throws(() => mapSheet([['Budget']], config), /MISSING_GROUP/);
  assert.throws(() => mapSheet([['Group']], config), /MISSING_METRIC/);
});
test('parses explicit numeric, date and percent formats', () => {
  assert.equal(parseNumber('1.234,5', { groupingSeparator: '.', decimalSeparator: ',' }), 1234.5);
  assert.equal(parseNumber('n/a'), null);
  assert.equal(parseNumber('1,2,3', { groupingSeparator: ',' }), null);
  assert.equal(parseNumber('1 23'), null);
  assert.equal(parseNumber(-1), null);
  assert.equal(parsePercent('0', { percentScale: 'percent' }), 0);
  assert.equal(parsePercent('80%', { percentScale: 'fraction' }), .8);
  assert.equal(parsePercent(.8, { percentScale: 'fraction' }), .8);
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('12/02/2026', { dateOrder: 'MDY' }), '2026-12-02');
});
test('prefers source total and never adds totals, older snapshots or ambiguous groups', () => {
  const rows = [{ date: '2026-12-01', rowType: 'snapshot', isTotal: true, budget: 99 }, { date: '2026-12-02', rowType: 'snapshot', group: 'BU1', budget: 10 }, { date: '2026-12-02', rowType: 'snapshot', group: 'BU3', budget: 20 }, { date: '2026-12-02', rowType: 'snapshot', isTotal: true, budget: 30 }];
  assert.equal(sourceSummary(rows).budget, 30);
  assert.equal(sourceSummary(rows.filter(row => !row.isTotal)), null);
  assert.equal(sourceSummary([...rows, { ...rows.at(-1) }]), null);
  assert.deepEqual(timeSeries([{ date: '2026-12-02', rowType: 'daily', newHires: 2 }, { date: '2026-12-02', rowType: 'daily', newHires: 3 }], 'daily', 'newHires').values, [null]);
});
