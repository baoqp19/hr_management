import { fetchStaffingPeriods, saveStaffingPeriod, hasToken } from './api.js';
import { validateStaffingPeriod, validateStaffingList } from './staffing-model.js';

const demoKey = 'vnhr.demo.staffing.v1';
export class StaffingStore extends EventTarget {
  constructor({ fetchPeriods = fetchStaffingPeriods, savePeriod = saveStaffingPeriod, authenticated = hasToken, storage = () => globalThis.localStorage } = {}) {
    super();
    Object.assign(this, { fetchPeriods, savePeriod, authenticated, storage });
    this.configure({ mode: 'demo' });
  }
  configure(config) { this.mode = config.mode; this.clear(); }
  clear() {
    this.epoch = (this.epoch || 0) + 1;
    this.periods = []; this.status = 'idle'; this.error = ''; this.inflight = null;
    this.emit();
  }
  emit() { this.dispatchEvent(new Event('change')); }
  readDemo() { return validateStaffingList(JSON.parse(this.storage()?.getItem(demoKey) || 'null')); }
  load({ refresh = false } = {}) {
    if (this.inflight) return this.inflight;
    if (!refresh && this.status === 'ready') return Promise.resolve();
    if (this.mode !== 'demo' && !this.authenticated()) return Promise.resolve();
    const epoch = this.epoch;
    this.status = 'loading'; this.error = ''; this.emit();
    this.inflight = Promise.resolve().then(() => this.mode === 'demo' ? this.readDemo() : this.fetchPeriods()).then(periods => {
      if (epoch !== this.epoch) return;
      this.periods = periods; this.status = 'ready';
    }).catch(error => {
      if (epoch !== this.epoch) return;
      this.status = 'error'; this.error = error.code || 'STAFFING_UNAVAILABLE';
    }).finally(() => { if (epoch === this.epoch) { this.inflight = null; this.emit(); } });
    return this.inflight;
  }
  async save(input) {
    if (this.status !== 'ready') throw new Error('STAFFING_UNAVAILABLE');
    const period = validateStaffingPeriod(input);
    const epoch = this.epoch;
    this.status = 'saving'; this.error = ''; this.emit();
    try {
      let saved;
      if (this.mode === 'demo') {
        const periods = this.readDemo();
        if ((periods.find(item => item.id === period.id)?.revision || null) !== period.revision) throw new Error('STAFFING_CONFLICT');
        saved = { ...period, revision: crypto.randomUUID(), updatedAt: new Date().toISOString() };
        const rows = Object.fromEntries([...periods.filter(item => item.id !== saved.id), saved].map(item => [item.id, item]));
        if (!this.storage()) throw new Error('STAFFING_UNAVAILABLE');
        this.storage().setItem(demoKey, JSON.stringify(rows));
      } else {
        if (!this.authenticated()) throw new Error('SIGN_IN_REQUIRED');
        saved = await this.savePeriod(period);
      }
      if (epoch !== this.epoch) return;
      this.periods = [...this.periods.filter(item => item.id !== saved.id), saved].sort((a, b) => a.startDate.localeCompare(b.startDate));
      return saved;
    } catch (error) {
      if (epoch === this.epoch) this.error = error.code || (['STAFFING_CONFLICT', 'SIGN_IN_REQUIRED'].includes(error.message) ? error.message : 'STAFFING_UNAVAILABLE');
      throw error;
    } finally { if (epoch === this.epoch) { this.status = 'ready'; this.emit(); } }
  }
}
export const staffingStore = new StaffingStore();
