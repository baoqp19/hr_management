import { appConfig } from '../config/app.config.js';
import { fetchRecruitment, hasToken } from './api.js';
import { mockRecruitment } from '../data/mock-data.js';
export class SyncController extends EventTarget {
  constructor({ mode, fetcher = fetchRecruitment, demoFetcher = mockRecruitment, authenticated = hasToken, interval = appConfig.syncIntervalMs, retryMax = appConfig.retryMaxMs, staleAfter = appConfig.staleAfterMs, now = Date.now } = {}) {
    super();
    Object.assign(this, { mode, fetcher, demoFetcher, authenticated, interval, retryMax, staleAfter, now });
    this.entries = Object.fromEntries(['dl', 'idl'].map(key => [key, { data: null, status: 'idle', error: null, failures: 0, lastSuccess: null }]));
    this.inflight = new Map(); this.timers = new Map(); this.running = false; this.generation = 0;
  }
  get(module) {
    const entry = this.entries[module];
    if (!entry) throw new Error('Unknown module');
    const aged = entry.lastSuccess !== null && this.now() - entry.lastSuccess > this.staleAfter;
    return { ...entry, status: aged && entry.status !== 'loading' ? 'stale' : entry.status };
  }
  emit(module) { this.dispatchEvent(new CustomEvent('change', { detail: { module, ...this.get(module) } })); }
  refresh(module) {
    if (this.inflight.has(module)) return this.inflight.get(module);
    const entry = this.entries[module];
    if (!entry) return Promise.reject(new Error('Unknown module'));
    clearTimeout(this.timers.get(module));
    if (this.mode === 'live' && !this.authenticated()) {
      entry.status = 'auth'; entry.error = 'SIGN_IN_REQUIRED'; this.emit(module); return Promise.resolve();
    }
    entry.status = 'loading'; entry.error = null; this.emit(module);
    const generation = this.generation;
    const promise = (async () => {
      try {
        let data = await Promise.resolve().then(() => this.mode === 'demo' ? this.demoFetcher(module) : this.fetcher(module));
        if (generation !== this.generation) return;
        if (module==='idl' && data.turnover?.error && entry.data?.turnover?.period) {
          data={...data,turnover:{...entry.data.turnover,error:data.turnover.error}};
        }
        entry.data = data; entry.status = 'success'; entry.lastSuccess = this.now(); entry.failures = 0;
      } catch (error) {
        if (generation !== this.generation) return;
        entry.status = error.status === 401 ? 'auth' : entry.data ? 'stale' : 'error';
        entry.error = error.code || 'NETWORK'; entry.failures += 1;
        if (error.status === 401) this.dispatchEvent(new CustomEvent('auth-expired', { detail: { code: entry.error } }));
      } finally {
        if (generation === this.generation) {
          this.inflight.delete(module);
          this.emit(module);
          if (this.running && entry.status !== 'auth') {
            const delay = Math.min(this.retryMax, this.interval * 2 ** Math.min(entry.failures, 5));
            this.timers.set(module, setTimeout(() => this.refresh(module), delay));
          }
        }
      }
    })();
    this.inflight.set(module, promise);
    return promise;
  }
  refreshAll() { return Promise.all(['dl', 'idl'].map(module => this.refresh(module))); }
  start() { this.running = true; return this.refreshAll(); }
  stop() { this.running = false; this.timers.forEach(clearTimeout); this.timers.clear(); }
  clear() {
    this.stop(); this.generation += 1; this.inflight.clear();
    for (const module of ['dl', 'idl']) { this.entries[module] = { data: null, status: 'auth', error: null, failures: 0, lastSuccess: null }; this.emit(module); }
  }
}
