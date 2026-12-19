import { idlPendingNote } from '../js/recruitment-ui.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapSheet } from '../server/data-mapper.js';
import { getSheetConfig } from '../config/sheets.config.js';
import { idlMonthContext } from '../js/idl-recruitment-data.js';
import { renderIDLChannels } from '../js/idl-recruitment.js';

test('IDL maps optional channel counts without inventing missing values', () => {
  const config = getSheetConfig('idl', {});
  const result = mapSheet([
    ['BU', '已招聘', '直招', '派遣', '劳务'],
    ['A专案', 10, 6, 3, 1], ['S专案', 0, 0, '', 'invalid'],
  ], config);
  assert.deepEqual(result.records.map(r => [r.directHires, r.dispatchHires, r.laborHires]), [[6, 3, 1], [0, null, null]]);
  assert.ok(result.warnings.includes('INVALID_laborHires'));
});

test('monthly channel totals exclude subtotals and calculate weighted shares', () => {
  const config = getSheetConfig('idl', {});
  const data = mapSheet([
    ['BU', '招募需求', '流程中', '已入职', '待招募', '开始日期', '直招', '派遣', '劳务'],
    ['A专案', 10, 0, 10, 0, '2026-01-01', 6, 3, 1],
    ['小计', 10, 0, 10, 0, '', 6, 3, 1],
    ['S专案', 30, 0, 30, 0, '2026-01-02', 24, 3, 3],
    ['合计', 40, 0, 40, 0, '', 30, 6, 4],
  ], config);
  const context = idlMonthContext(data, { month: '2026-01' });
  assert.deepEqual([context.summary.directHires, context.summary.dispatchHires, context.summary.laborHires], [30, 6, 4]);
  const html = renderIDLChannels(context.records);
  assert.match(html, /A专案/); assert.match(html, /S专案/);
  assert.match(html, /75(?:[.,]0)?%/);
  data.records[0].dispatchHires = null;
  assert.equal(idlMonthContext(data, { month: '2026-01' }).summary.dispatchHires, null);
});

test('IDL hiring pause applies only to available counts through the end of 2026',()=>{
  assert.equal(idlPendingNote(27,'2026-12-18'),'');
  assert.equal(idlPendingNote(27,'2026-12-19'),'(停招)');
  assert.equal(idlPendingNote(27,'2026-12-31'),'(停招)');
  assert.equal(idlPendingNote(null,'2026-12-31'),'');
  assert.equal(idlPendingNote(27,'2027-01-01'),'');
});
