import { fetchSeedInstructors, saveSeedInstructors, hasToken } from './api.js';
import { initialSeedRecord, validateSeedRecord } from './seed-instructors-model.js';

export const seedDemoKey = 'vnhr.demo.seed-instructors.v1';
export class SeedInstructorStore extends EventTarget {
  constructor({ fetchRecord=fetchSeedInstructors, saveRecord=saveSeedInstructors, authenticated=hasToken, storage=()=>globalThis.localStorage } = {}) {
    super(); Object.assign(this, {fetchRecord, saveRecord, authenticated, storage}); this.configure({mode:'demo'});
  }
  configure(config) { this.mode = config.mode; this.clear(); }
  clear() {
    this.epoch = (this.epoch || 0) + 1;
    this.record = null; this.loaded = false; this.status = 'idle'; this.error = ''; this.inflight = null; this.emit();
  }
  emit() { this.dispatchEvent(new Event('change')); }
  current() { return this.record || initialSeedRecord(); }
  readDemo() {
    const raw = this.storage()?.getItem(seedDemoKey);
    return raw == null ? null : validateSeedRecord(JSON.parse(raw), {remote:true});
  }
  load({refresh=false} = {}) {
    if (this.inflight) return this.inflight;
    if (this.status === 'saving' || (!refresh && this.loaded) || (this.mode !== 'demo' && !this.authenticated())) return Promise.resolve();
    const epoch = this.epoch;
    // Assign the promise before emitting: UI listeners can synchronously bind again.
    this.status = 'loading'; this.error = '';
    this.inflight = Promise.resolve().then(() => this.mode === 'demo' ? this.readDemo() : this.fetchRecord()).then(value => {
      if (epoch !== this.epoch) return;
      this.record = value === null ? null : validateSeedRecord(value, {remote:true});
      this.loaded = true; this.status = 'ready';
    }).catch(error => {
      if (epoch !== this.epoch) return;
      this.error = error.code || error.message || 'SEED_UNAVAILABLE'; this.status = 'error';
      if (['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(this.error)) this.dispatchEvent(new Event('auth-expired'));
    }).finally(() => { if (epoch === this.epoch) { this.inflight = null; this.emit(); } });
    this.emit();
    return this.inflight;
  }
  async save(input) {
    if (this.status !== 'ready') throw new Error('SEED_UNAVAILABLE');
    const record = validateSeedRecord(input); const epoch = this.epoch;
    this.status = 'saving'; this.error = ''; this.emit();
    try {
      let saved;
      if (this.mode === 'demo') {
        const previous = this.readDemo();
        if ((previous?.revision || null) !== record.revision) throw new Error('SEED_CONFLICT');
        saved = validateSeedRecord({...record, revision:crypto.randomUUID(), updatedAt:new Date().toISOString()}, {remote:true});
        const storage = this.storage();
        if (!storage) throw new Error('SEED_UNAVAILABLE');
        storage.setItem(seedDemoKey, JSON.stringify(saved));
      } else {
        if (!this.authenticated()) throw new Error('SIGN_IN_REQUIRED');
        saved = validateSeedRecord(await this.saveRecord(record), {remote:true});
      }
      if (epoch !== this.epoch) return;
      this.record = saved;
      return saved;
    } catch (error) {
      if (epoch === this.epoch) {
        this.error = error.code || error.message || 'SEED_UNAVAILABLE';
        if (['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(this.error)) this.dispatchEvent(new Event('auth-expired'));
      }
      throw error;
    } finally { if (epoch === this.epoch) { this.status = 'ready'; this.emit(); } }
  }
}
export const seedInstructorStore = new SeedInstructorStore();
