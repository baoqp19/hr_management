import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { setSessionAuthenticated } from '../js/api.js';
import * as store from '../js/task-store.js';

const originalFetch = globalThis.fetch;
const input = { title: 'Existing task', owner: 'HR', category: 'training', priority: 'medium', dueDate: '2026-12-31', status: 'todo', progress: 0 };
const record = { ...input, id: 'task-one', revision: 'first', createdAt: '2026-12-02', updatedAt: '2026-12-02T00:00:00Z', completedAt: null };
let controller, mutate, memory;
async function until(check) {
  for (let i = 0; i < 100; i++) { if (check()) return; await delay(2); }
  assert.fail('Timed out waiting for task state');
}
function snapshot(tasks) { controller.enqueue(new TextEncoder().encode(`event: snapshot\ndata: ${JSON.stringify({ tasks })}\n\n`)); }
async function setup(rows = []) {
  memory = new Map([['vnhr.demo.tasks.v1', JSON.stringify(rows)]]);
  globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  globalThis.window = new EventTarget();
  globalThis.fetch = async (url, options) => {
    if (url === '/api/tasks-stream') {
      return new Response(new ReadableStream({ start(value) {
        controller = value;
        options.signal.addEventListener('abort', () => { try { value.error(new DOMException('Aborted', 'AbortError')); } catch {} }, { once: true });
        snapshot([]);
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
    }
    return mutate(JSON.parse(options.body), options.method);
  };
  setSessionAuthenticated(true);
  store.configureTasks({ mode: 'live', tasksConfigured: true });
  store.startTaskSync();
  await until(() => store.getTaskState().status === 'connected');
}
afterEach(() => {
  store.stopTaskSync(); setSessionAuthenticated(false);
  globalThis.fetch = originalFetch;
  delete globalThis.localStorage; delete globalThis.window;
});

test('shared mode never seeds demo data or stores live task content in browser storage', async () => {
  await setup();
  assert.deepEqual(store.getTasks(), []);
  mutate = async body => Response.json({ task: { ...record, ...body, revision: 'created' } });
  await store.saveTask(input);
  assert.equal(store.getTasks().length, 1);
  assert.equal(memory.get('vnhr.demo.tasks.v1'), '[]');
  assert.deepEqual([...memory.keys()], ['vnhr.demo.tasks.v1']);
  mutate = async () => Response.json({ code: 'TASKS_UNAVAILABLE' }, { status: 503 });
  const before = store.getTasks();
  await assert.rejects(store.saveTask({ ...before[0], title: 'Must not appear saved' }));
  assert.deepEqual(store.getTasks(), before);
});

test('late write acknowledgement cannot resurrect a task already deleted by realtime updates', async () => {
  await setup(); snapshot([record]); await until(() => store.getTasks().length === 1);
  let finish;
  mutate = () => new Promise(resolve => { finish = resolve; });
  const pending = store.saveTask({ ...record, title: 'Edited' });
  await until(() => finish);
  snapshot([{ ...record, title: 'Edited', revision: 'newer' }]); snapshot([]);
  await until(() => store.getTasks().length === 0);
  finish(Response.json({ task: { ...record, title: 'Edited', revision: 'newer' } }));
  await pending;
  assert.deepEqual(store.getTasks(), []);
});

test('logout clears live data and ignores an outstanding successful write', async () => {
  await setup(); snapshot([record]); await until(() => store.getTasks().length === 1);
  let finish;
  mutate = () => new Promise(resolve => { finish = resolve; });
  const pending = store.saveTask({ ...record, title: 'Edited after logout' });
  await until(() => finish);
  store.stopTaskSync();
  finish(Response.json({ task: { ...record, revision: 'newer' } }));
  assert.equal(await pending, false);
  assert.deepEqual(store.getTasks(), []);
  assert.equal(store.getTaskState().status, 'signed-out');
});

test('legacy import is explicit, keeps original records and marks successful imports', async () => {
  const old = [{ ...input, id: 'local-task' }, { ...input, id: 'sample-1', title: 'Edited former sample' }];
  await setup(old);
  assert.deepEqual(store.getTasks(), []);
  assert.equal(store.legacyTasks().length, 2);
  mutate = async body => Response.json({ task: { ...record, ...body, revision: 'imported' } });
  assert.equal(await store.importLegacyTasks(), 2);
  assert.equal(store.getTasks().length, 2);
  assert.equal(store.legacyTasks().length, 0);
  assert.equal(await store.importLegacyTasks(), 0);
  assert.equal(memory.get('vnhr.demo.tasks.v1'), JSON.stringify(old));
  store.stopTaskSync();
  store.configureTasks({ mode: 'live', tasksConfigured: false });
  assert.equal(store.getTaskState().status, 'unconfigured');
  await assert.rejects(store.saveTask(input));
  assert.deepEqual(store.getTasks(), []);
});
