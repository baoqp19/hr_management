import { openTaskStream, ApiError } from './api.js';
import { readEventStream } from './event-stream.js';
import { validateTaskList } from './task-model.js';

export class TaskRealtimeClient {
  constructor({ open = openTaskStream, onSnapshot, onStatus, onAuthError, retryDelay = 1000 } = {}) {
    Object.assign(this, { open, onSnapshot, onStatus, onAuthError, retryDelay });
    this.generation = 0; this.failures = 0; this.running = false;
  }
  start() {
    if (this.running) return;
    this.running = true; this.failures = 0;
    this.onStatus?.('connecting');
    this.connect(++this.generation);
  }
  stop() {
    this.running = false; this.generation++;
    clearTimeout(this.timer); clearTimeout(this.watchdog); this.controller?.abort();
  }
  async connect(generation) {
    if (!this.running || generation !== this.generation) return;
    const controller = new AbortController();
    this.controller = controller;
    // A hung proxy must not leave the UI reporting a healthy connection forever.
    const watchdog = setTimeout(() => controller.abort(), 35000);
    this.watchdog = watchdog;
    let planned = false;
    let received = false;
    try {
      const body = await this.open(controller.signal);
      if (generation !== this.generation) { await body.cancel(); return; }
      await readEventStream(body, (event, data) => {
        if (generation !== this.generation || !this.running) return;
        if (event === 'failure') throw new ApiError(data.code || 'TASKS_UNAVAILABLE');
        if (event === 'reconnect') { planned = true; return; }
        if (event !== 'snapshot') throw new ApiError('INVALID_TASK_DATA');
        const tasks = validateTaskList(data.tasks);
        received = true; this.failures = 0;
        this.onSnapshot?.(tasks);
        this.onStatus?.('connected');
      });
      if (!planned || !received) throw new ApiError('TASKS_UNAVAILABLE');
    } catch (error) {
      if (generation !== this.generation || !this.running) return;
      if ([401, 403].includes(error.status)) {
        this.onAuthError?.(error.code || 'SESSION_EXPIRED');
        this.stop(); return;
      }
      this.failures++;
      this.onStatus?.('reconnecting', error.code || 'TASKS_UNAVAILABLE');
    } finally { clearTimeout(watchdog); controller.abort(); }
    if (this.running && generation === this.generation) {
      const delay = planned && received ? 100 : Math.min(30000, this.retryDelay * 2 ** Math.min(this.failures - 1, 5));
      this.timer = setTimeout(() => this.connect(generation), delay);
    }
  }
}
