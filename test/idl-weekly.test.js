import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyIDL } from '../server/idl-weekly.js';
import { renderIDLChannels } from '../js/idl-recruitment.js';

test('IDL uses latest weekly demand, actual starts and weighted shares', () => {
  const block = (name,n) => [
    [name,'需求','',40,40,0],
    ['','实际入职','直招',n,0,null],
    ['','','派遣',0,2,null],
    ['','','劳务',0,0,1],
  ];
  const weeks = weeklyIDL([
    ['','','','12月12','12月13','12月19'],['','','','WK51','','WK52'],
    ...block('A项目',0), ...block('S项目',4),
  ]);
  assert.equal(weeks.length,2);
  const rows = weeks[0].records;
  assert.equal(rows[2].demand,80);
  assert.equal(rows[2].hired,8);
  assert.equal(weeks[1].records[2].directHires,null);
  const html = renderIDLChannels(rows,weeks);
  assert.match(html,/50%/);
  assert.match(html,/WK52/);
  assert.match(html,/周需求|Nhu cầu tuần/);
});
