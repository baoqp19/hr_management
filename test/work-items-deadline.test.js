import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workItemDeadline} from '../js/work-items-deadline.js';

test('deadline warnings cover overdue, today and two days ahead, but exclude completed and missing dates',()=>{
  const today='2026-12-15';
  assert.equal(workItemDeadline('2026-12-14',30,today),'overdue');
  for(const date of ['2026-12-15','2026-12-16','2026-12-17'])assert.equal(workItemDeadline(date,99,today),'soon');
  assert.equal(workItemDeadline('2026-12-18',0,today),null);
  assert.equal(workItemDeadline('2026-12-14',100,today),null);
  assert.equal(workItemDeadline('',0,today),null);
  assert.equal(workItemDeadline('2026-02-30',0,today),null);
  assert.equal(workItemDeadline('2027-01-01',0,'2026-12-30'),'soon');
});
