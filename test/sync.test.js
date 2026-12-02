import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyncController } from '../js/sync.js';
test('coalesces simultaneous requests and retains real data on failure without invoking demo', async () => {
  let calls = 0;
  let rejectNext = false;
  let resolveFirst;
  const data = { source: 'google-sheets', records: [{ budget: 50 }] };
  const sync = new SyncController({ mode: 'live', authenticated: () => true, fetcher: () => {
    calls++;
    if (rejectNext) return Promise.reject(new Error('offline'));
    return new Promise(resolve => { resolveFirst = resolve; });
  }, demoFetcher: () => { throw new Error('Demo must never be used'); } });
  const first = sync.refresh('dl');
  const duplicate = sync.refresh('dl');
  assert.equal(first, duplicate);
  await Promise.resolve();
  resolveFirst(data);
  await first;
  assert.equal(calls, 1);
  rejectNext = true;
  await sync.refresh('dl');
  assert.equal(sync.get('dl').status, 'stale');
  assert.equal(sync.get('dl').data, data);
});
test('first failure has no data; stale age is calculated from last success', async () => {
  let clock = 1000;
  let fail = true;
  const sync = new SyncController({ mode: 'live', authenticated: () => true, now: () => clock, staleAfter: 100, fetcher: () => { if (fail) throw new Error('offline'); return { records: [] }; } });
  await sync.refresh('dl');
  assert.equal(sync.get('dl').data, null);
  assert.equal(sync.get('dl').status, 'error');
  fail = false; await sync.refresh('dl');
  assert.equal(sync.get('dl').status, 'success');
  clock = 1200;
  assert.equal(sync.get('dl').status, 'stale');
});
test('sign out discards data and late in-flight responses', async () => {
  let resolve;
  const sync = new SyncController({ mode: 'live', authenticated: () => true, fetcher: () => new Promise(done => { resolve = done; }) });
  const request = sync.refresh('idl'); await Promise.resolve();
  sync.clear(); resolve({ records: [{ budget: 42 }] }); await request;
  assert.equal(sync.get('idl').data, null);
  assert.equal(sync.get('idl').status, 'auth');
});
test('live mode without login does not issue source or demo requests', async () => {
  const fail = () => assert.fail('must not fetch');
  const sync = new SyncController({ mode: 'live', authenticated: () => false, fetcher: fail, demoFetcher: fail });
  await sync.refreshAll();
  assert.equal(sync.get('dl').status, 'auth');
});
