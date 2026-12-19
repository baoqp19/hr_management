import {fetchRelationsCases,saveRelationsCases,hasToken} from './api.js';
import {validateCasesRecord,summarizeCases} from './relations-cases-model.js';
import {validateRelationsSummary} from './relations-summary-model.js';
import {today} from './utils.js';

export class RelationsSummaryStore extends EventTarget {
  constructor({fetcher=fetchRelationsCases,saver=saveRelationsCases,authenticated=hasToken,interval=0,storage=()=>globalThis.localStorage}={}) {
    super();Object.assign(this,{fetcher,saver,authenticated,interval,storage});this.configure({mode:'demo'});
  }
  configure({mode}) {this.mode=mode;this.clear();}
  emit(){this.dispatchEvent(new Event('change'));}
  stop(){this.running=false;clearTimeout(this.timer);}
  clear(){this.stop();this.epoch=(this.epoch || 0)+1;this.data=null;this.record=null;this.loaded=false;this.status='idle';this.error='';this.inflight=null;this.emit();}
  start(){this.running=true;return this.load();}
  current(){return this.record || {entries:[],source:'',revision:null};}
  readDemo(){const raw=this.storage()?.getItem('vnhr.demo.relations-cases.v1');return raw ? validateCasesRecord(JSON.parse(raw),{remote:true}) : {entries:[],source:'',revision:null};}
  applyRecord(input) {
    this.record=validateCasesRecord(input,{remote:input.revision!==null && input.revision!==undefined});
    const source=this.mode==='demo'?'demo':'relations-cases';
    this.data=validateRelationsSummary(summarizeCases(this.record.entries,{asOf:today(),source}),{source});
  }
  load({refresh=false}={}) {
    if(this.inflight)return this.inflight;
    if(this.status==='saving' || (this.loaded && !refresh) || !['demo','live'].includes(this.mode) || (this.mode==='live' && !this.authenticated()))return Promise.resolve();
    clearTimeout(this.timer);
    const epoch=this.epoch;this.status='loading';this.error='';
    const operation=Promise.resolve().then(()=>this.mode==='demo' ? this.readDemo() : this.fetcher()).then(data=>{
      if(epoch!==this.epoch)return;
      if(Array.isArray(data?.entries))this.applyRecord(data);
      else this.data=validateRelationsSummary(data,{source:this.mode==='demo' ? 'demo' : 'google-sheets'});
      this.loaded=true;this.status='ready';
    }).catch(error=>{
      if(epoch!==this.epoch)return;
      this.status='error';this.error=error.code || 'RELATIONS_SOURCE_UNAVAILABLE';
      if(error.status===401 || ['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(error.code))this.dispatchEvent(new Event('auth-expired'));
    }).finally(()=>{
      if(epoch!==this.epoch)return;
      this.inflight=null;this.emit();
      if(this.running && this.interval>0)this.timer=setTimeout(()=>this.load({refresh:true}),this.interval);
    });
    this.inflight=operation;this.emit();return operation;
  }
  async save(input) {
    if(this.status!=='ready' || !this.record)throw new Error('RELATIONS_UNAVAILABLE');
    const record=validateCasesRecord(input);const epoch=this.epoch;
    this.status='saving';this.error='';this.emit();
    try {
      let saved;
      if(this.mode==='demo') {
        if(this.readDemo().revision!==record.revision)throw new Error('RELATIONS_CONFLICT');
        saved=validateCasesRecord({...record,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()},{remote:true});
        if(!this.storage())throw new Error('RELATIONS_UNAVAILABLE');
        this.storage().setItem('vnhr.demo.relations-cases.v1',JSON.stringify(saved));
      } else {
        if(!this.authenticated())throw new Error('SIGN_IN_REQUIRED');
        saved=validateCasesRecord(await this.saver(record,this.record),{remote:true});
      }
      if(epoch!==this.epoch)return;
      this.applyRecord(saved);return saved;
    } catch(error) {
      if(epoch===this.epoch){this.error=error.code||error.message||'RELATIONS_UNAVAILABLE';if(error.status===401 || ['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(this.error))this.dispatchEvent(new Event('auth-expired'));}
      throw error;
    } finally {if(epoch===this.epoch){this.status='ready';this.emit();}}
  }
}
export const relationsSummaryStore=new RelationsSummaryStore({interval:60000});
