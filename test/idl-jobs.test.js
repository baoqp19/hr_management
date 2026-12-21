import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createRecruitmentHandler } from '../server/recruitment-handler.js';
import { bindJobLibrary, renderJobLibrary } from '../js/idl-jobs.js';

test('IDL library requires authentication and supports combined department and title filters', async t => {
  const req = { method: 'GET', url: '/api/idl?library=jd' };
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
  const env = { DATA_MODE: 'live' };
  await createRecruitmentHandler('idl', { env, requireUser() { throw Error(); } })(req, res);
  assert.equal(res.data.jobs, undefined);
  await createRecruitmentHandler('idl', { env, requireUser() {} })(req, res);
  assert.equal(res.code, 200);
  const { jobs } = res.data;
  assert.equal(jobs.length, 88);
  assert.equal(jobs.filter(job => job.group === 'BU').length, 64);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, req.url);
    return Response.json(res.data);
  });
  const { document, Event } = parseHTML(renderJobLibrary());
  await bindJobLibrary(document, { mode: 'live' });
  const count = () => document.querySelectorAll('tbody tr').length;
  assert.equal(count(), 88);
  const select = document.querySelector('select');
  select.querySelector('[value="周边"]').selected = true;
  select.dispatchEvent(new Event('change'));
  assert.equal(count(), 24);
  const input = document.querySelector('input');
  input.value = ' ehs ';
  input.dispatchEvent(new Event('input'));
  assert.equal(count(), 2);
  input.value = 'CNC';
  input.dispatchEvent(new Event('input'));
  assert.ok(document.querySelector('td[colspan="4"]'));
});
