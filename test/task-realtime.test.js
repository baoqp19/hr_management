import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { HttpError } from '../server/auth.js';
import { createTaskHandler } from '../server/task-handler.js';
import { createTaskStreamHandler, applyDatabaseEvent } from '../server/task-stream-handler.js';
import { TaskRealtimeClient } from '../js/task-realtime.js';
import { createTaskDatabase, taskDatabaseUrl } from '../server/task-database.js';
import { readEventStream } from '../js/event-stream.js';

const input = { id: 'test-task', title: 'Shared task', owner: 'HR', category: 'training', priority: 'high', dueDate: '2026-12-31', status: 'todo', progress: 0 };
const record = { ...input, revision: 'revision-1', createdAt: '2026-12-02', updatedAt: '2026-12-02T00:00:00Z', completedAt: null };
function fakeDatabase() {
  const rows = new Map();
  const listeners = new Set();
  let opens = 0;
  function notify() { for (const listener of listeners) listener(); }
  return {
    rows,
    get opens() { return opens; },
    async get(id) { const task = rows.get(id) || null; return { task: structuredClone(task), etag: task?.revision || 'null_etag' }; },
    async list() { return Object.fromEntries(rows); },
    async put(task, etag) {
      if ((rows.get(task.id)?.revision || 'null_etag') !== etag) throw new HttpError(409, 'TASK_CONFLICT');
      rows.set(task.id, structuredClone(task)); notify();
    },
    async remove(id, etag) {
      if ((rows.get(id)?.revision || 'null_etag') !== etag) throw new HttpError(409, 'TASK_CONFLICT');
      rows.delete(id); notify();
    },
    async stream(signal) {
      opens++;
      return new ReadableStream({ start(controller) {
        const send = () => controller.enqueue(new TextEncoder().encode(`event: put\ndata: ${JSON.stringify({ path: '/', data: Object.fromEntries(rows) })}\n\n`));
        const close = () => { listeners.delete(send); controller.error(new DOMException('Aborted', 'AbortError')); };
        listeners.add(send); send();
        if (signal.aborted) close(); else signal.addEventListener('abort', close, { once: true });
      } });
    },
  };
}
async function until(check) {
  for (let i = 0; i < 100; i++) { if (check()) return; await delay(10); }
  assert.fail('Timed out waiting for realtime update');
}
function response() { return { headers: {}, statusCode: null, body: null, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }

test('two independent clients receive create, edit and delete immediately; reconnect loads persisted state', async context => {
  const database = fakeDatabase();
  const dependencies = { env: { DATA_MODE: 'live' }, database, durationMs: 60, requireUser: async req => {
    if (!['Bearer user-a', 'Bearer user-b'].includes(req.headers.authorization)) throw new HttpError(401, 'SIGN_IN_REQUIRED');
  } };
  const mutate = createTaskHandler(dependencies);
  const stream = createTaskStreamHandler(dependencies);
  const server = createServer((req, res) => {
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return res; };
    (req.url === '/stream' ? stream : mutate)(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let a, b;
  const statuses = [];
  const open = token => async signal => {
    const result = await fetch(`${origin}/stream`, { headers: { Authorization: `Bearer ${token}` }, signal });
    assert.equal(result.status, 200); return result.body;
  };
  const first = new TaskRealtimeClient({ open: open('user-a'), onSnapshot: rows => { a = rows; }, onStatus: state => statuses.push(state) });
  const second = new TaskRealtimeClient({ open: open('user-b'), onSnapshot: rows => { b = rows; } });
  context.after(async () => { first.stop(); second.stop(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const request = (method, body, token = 'user-a') => fetch(`${origin}/tasks`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  first.start(); second.start();
  await until(() => a && b);
  assert.deepEqual(a, []); assert.deepEqual(b, []);
  const created = await request('POST', input);
  assert.equal(created.status, 201);
  const original = (await created.json()).task;
  await until(() => a.length === 1 && b.length === 1);
  assert.equal(a[0].id, input.id); assert.equal(b[0].title, input.title);
  const edited = await request('PUT', { ...original, title: 'Edited by another member', progress: 40 }, 'user-b');
  assert.equal(edited.status, 200);
  const current = (await edited.json()).task;
  await until(() => a[0]?.revision === current.revision && b[0]?.revision === current.revision);
  const stale = await request('PUT', { ...original, title: 'Must not overwrite newer version' });
  assert.equal(stale.status, 409);
  const staleDelete = await request('DELETE', { id: original.id, revision: original.revision });
  assert.equal(staleDelete.status, 409);
  second.stop(); b = undefined; second.start();
  await until(() => b?.[0]?.revision === current.revision);
  assert.equal(b[0].title, 'Edited by another member');
  await until(() => database.opens >= 4);
  const removed = await request('DELETE', { id: current.id, revision: current.revision });
  assert.equal(removed.status, 200);
  await until(() => a.length === 0 && b.length === 0);
  const noAccess = await request('POST', { ...input, id: 'not-allowed' }, 'intruder');
  assert.equal(noAccess.status, 401); assert.equal(database.rows.size, 0);
  assert.ok(statuses.includes('connected'));
  assert.equal(statuses.includes('reconnecting'), false);
});

test('concurrent editors cannot both overwrite the same revision', async () => {
  const database = fakeDatabase(); database.rows.set(record.id, record);
  const handler = createTaskHandler({ env: { DATA_MODE: 'live' }, database, requireUser: async () => ({}) });
  const responses = [response(), response()];
  await Promise.all(responses.map((res, i) => handler({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: { ...record, title: `Editor ${i}` } }, res)));
  assert.deepEqual(responses.map(res => res.statusCode).sort(), [200, 409]);
});

test('task API validates fields and IDs, filters private fields and sanitizes database failures', async () => {
  const database = fakeDatabase();
  const handler = createTaskHandler({ env: { DATA_MODE: 'live' }, database, requireUser: async () => ({}) });
  for (const body of [{ ...input, id: '../private' }, { ...input, progress: 999 }]) {
    const res = response(); await handler({ method: 'POST', headers: { 'content-type': 'application/json' }, body }, res);
    assert.equal(res.statusCode, 400);
  }
  database.rows.set(record.id, { ...record, secret: 'PRIVATE' });
  const list = response(); await handler({ method: 'GET', headers: {} }, list);
  assert.equal(JSON.stringify(list.body).includes('PRIVATE'), false);
  const failed = createTaskHandler({ env: { DATA_MODE: 'live' }, requireUser: async () => ({}), database: { list: async () => { throw new Error('PRIVATE_KEY'); } } });
  const res = response(); await failed({ method: 'GET', headers: {} }, res);
  assert.deepEqual(res.body, { code: 'TASKS_UNAVAILABLE' });
  const unsupported = response(); await handler({ method: 'PATCH', headers: {} }, unsupported);
  assert.equal(unsupported.statusCode, 405);
});

test('database REST requests use server credentials and conditional writes', async () => {
  const calls = [];
  const database = createTaskDatabase({ TASKS_DATABASE_URL: 'https://example-default-rtdb.firebaseio.com' }, {
    accessToken: async () => 'SERVER_ONLY_TOKEN',
    fetch: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify(record), { headers: { etag: 'revision-1' } });
    },
  });
  const previous = await database.get(record.id);
  await database.put(record, previous.etag); await database.remove(record.id, previous.etag);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer SERVER_ONLY_TOKEN');
  assert.equal(calls[1].options.headers['If-Match'], 'revision-1');
  assert.equal(calls[2].options.headers['If-Match'], 'revision-1');
  assert.ok(calls.every(call => !call.url.includes('SERVER_ONLY_TOKEN')));
  assert.throws(() => taskDatabaseUrl({ TASKS_DATABASE_URL: 'http://localhost/private' }), { code: 'TASKS_NOT_CONFIGURED' });
  assert.throws(() => taskDatabaseUrl({ TASKS_DATABASE_URL: 'https://evil.com' }), { code: 'TASKS_NOT_CONFIGURED' });
});

test('SSE parser handles split Unicode and CRLF frames; Firebase changes include deletes and omitted nulls', async () => {
  const encoder = new TextEncoder();
  const bytes = encoder.encode('event: snapshot\r\ndata: {"title":"Nhiệm vụ 中文"}\r\n\r\n');
  const events = [];
  await readEventStream(new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); } }), (event, data) => events.push([event, data]));
  assert.deepEqual(events, [['snapshot', { title: 'Nhiệm vụ 中文' }]]);
  const noNull = { ...record }; delete noNull.completedAt;
  let state = applyDatabaseEvent({}, 'put', { path: '/', data: { [record.id]: noNull } });
  assert.equal(state[record.id].completedAt, null);
  state = applyDatabaseEvent(state, 'patch', { path: `/${record.id}`, data: { title: 'Updated' } });
  assert.equal(state[record.id].title, 'Updated');
  state = applyDatabaseEvent(state, 'put', { path: `/${record.id}`, data: null });
  assert.deepEqual(state, {});
  assert.throws(() => applyDatabaseEvent({}, 'patch', { path: '/', data: { '__proto__/polluted': true } }));
  assert.equal({}.polluted, undefined);
});

test('client retries a failed connection, and stop discards late snapshots', async () => {
  let attempts = 0, controller, latest;
  const statuses = [];
  const client = new TaskRealtimeClient({ retryDelay: 1, open: async () => {
    if (++attempts === 1) throw new Error('offline');
    return new ReadableStream({ start(value) { controller = value; } });
  }, onSnapshot: rows => { latest = rows; }, onStatus: state => statuses.push(state) });
  try {
    client.start(); await until(() => controller);
    assert.ok(statuses.includes('reconnecting'));
    client.stop();
    controller.enqueue(new TextEncoder().encode(`event: snapshot\ndata: ${JSON.stringify({ tasks: [record] })}\n\n`));
    controller.close(); await delay(10);
    assert.equal(latest, undefined);
  } finally { client.stop(); }
});
