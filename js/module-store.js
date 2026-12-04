import { fetchModuleEntries, saveModuleEntry, hasToken } from './api.js';
import { validateModuleEntry, validateModuleEntries } from './module-model.js';
import { trainingSamples, relationSamples } from '../data/mock-data.js';

const demoKey = 'vnhr.demo.modules.v1';
const demoEntries = () => [ ...trainingSamples.map((row, i) => ({...row, module:'training', id:`training-sample-${i}`})),
  ...relationSamples.map((row, i) => ({...row, module:'relations', id:`relations-sample-${i}`})) ]
  .map(row => ({...row, revision:'sample', updatedAt:new Date().toISOString()}));

export class ModuleStore extends EventTarget {
  constructor({fetchEntries=fetchModuleEntries, saveEntry=saveModuleEntry, authenticated=hasToken, storage=()=>globalThis.localStorage} = {}) {
    super(); Object.assign(this, {fetchEntries, saveEntry, authenticated, storage}); this.configure({mode:'demo'});
  }
  configure(config) { this.mode = config.mode; this.clear(); }
  clear() {
    this.epoch = (this.epoch || 0) + 1; this.entries = []; this.status = 'idle';
    this.error = ''; this.loaded = false; this.inflight = null; this.emit();
  }
  emit() { this.dispatchEvent(new Event('change')); }
  rows(module) { return this.entries.filter(row => row.module === module); }
  readDemo() {
    const value = this.storage()?.getItem(demoKey);
    return validateModuleEntries(value === null || value === undefined ? demoEntries() : JSON.parse(value));
  }
  load({refresh=false} = {}) {
    if (this.inflight) return this.inflight;
    if (this.status === 'saving' || (!refresh && this.loaded) || (this.mode !== 'demo' && !this.authenticated())) return Promise.resolve();
    const epoch = this.epoch; this.status = 'loading'; this.error = ''; this.emit();
    this.inflight = Promise.resolve().then(() => this.mode === 'demo' ? this.readDemo() : this.fetchEntries()).then(entries => {
      if (epoch !== this.epoch) return;
      this.entries = validateModuleEntries(entries); this.status = 'ready'; this.loaded = true;
    }).catch(error => { if (epoch === this.epoch) { this.status = 'error'; this.error = error.code || error.message || 'MODULE_UNAVAILABLE'; } })
      .finally(() => { if (epoch === this.epoch) { this.inflight = null; this.emit(); } });
    return this.inflight;
  }
  async save(input) {
    if (this.status !== 'ready') throw new Error('MODULE_UNAVAILABLE');
    const entry = validateModuleEntry(input); const epoch = this.epoch;
    this.status = 'saving'; this.error = ''; this.emit();
    try {
      let saved;
      if (this.mode === 'demo') {
        const rows = this.readDemo(); const previous = rows.find(row => row.id === entry.id);
        if ((previous?.revision || null) !== entry.revision || (previous && previous.module !== entry.module)) throw new Error('MODULE_CONFLICT');
        saved = {...entry, revision:crypto.randomUUID(), updatedAt:new Date().toISOString()};
        if (!this.storage()) throw new Error('MODULE_UNAVAILABLE');
        this.storage().setItem(demoKey, JSON.stringify([...rows.filter(row => row.id !== saved.id), saved]));
      } else {
        if (!this.authenticated()) throw new Error('SIGN_IN_REQUIRED');
        saved = validateModuleEntry(await this.saveEntry(entry), {remote:true});
        if (saved.id !== entry.id || saved.module !== entry.module) throw new Error('INVALID_RESPONSE');
      }
      if (epoch !== this.epoch) return;
      this.entries = validateModuleEntries([...this.entries.filter(row => row.id !== saved.id), saved]);
      return saved;
    } catch (error) {
      if (epoch === this.epoch) this.error = error.code || error.message || 'MODULE_UNAVAILABLE';
      throw error;
    } finally { if (epoch === this.epoch) { this.status = 'ready'; this.emit(); } }
  }
}
export const moduleStore = new ModuleStore();
