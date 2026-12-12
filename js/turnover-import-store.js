import { fetchTurnoverWeeks, fetchTurnoverWeek, saveTurnoverWeek, hasToken } from './api.js';
import { turnoverSummary, validateTurnoverSummary, validateTurnoverWeek, operationsGroup } from './turnover-import-model.js';
import {monthlyTurnover,monthSources} from './turnover-monthly-model.js';

export const turnoverDemoKey='vnhr.demo.idl-turnover.v1';
export class TurnoverImportStore extends EventTarget {
  constructor({list=fetchTurnoverWeeks,detail=fetchTurnoverWeek,save=saveTurnoverWeek,authenticated=hasToken,storage=()=>globalThis.localStorage}={}) {
    super();Object.assign(this,{listRequest:list,detailRequest:detail,saveRequest:save,authenticated,storage});this.configure({mode:'demo'});
  }
  configure(config){this.mode=config.mode;this.clear();}
  get currentWeeks(){return this.weeks.filter(week=>week.records.length===3&&week.records[0].group===operationsGroup&&week.records[1].group==='周边');}
  clear(){this.epoch=(this.epoch||0)+1;this.weeks=[];this.details=new Map();this.detailJobs=new Map();this.status='idle';this.loaded=false;this.error='';this.inflight=null;this.emit();}
  emit(){this.dispatchEvent(new Event('change'));}
  failure(error){this.error=error.code||error.message||'TURNOVER_UNAVAILABLE';if(['SIGN_IN_REQUIRED','INVALID_SESSION'].includes(this.error))this.dispatchEvent(new Event('auth-expired'));}
  readDemo(){const value=JSON.parse(this.storage()?.getItem(turnoverDemoKey)||'{}');if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('TURNOVER_UNAVAILABLE');return Object.fromEntries(Object.entries(value).map(([id,row])=>{if(id!==row?.id)throw new Error();return [id,validateTurnoverWeek(row,{remote:true})];}));}
  load({refresh=false}={}) {
    if(this.inflight)return this.inflight;
    if(this.status==='saving'||(!refresh&&this.loaded)||(this.mode!=='demo'&&!this.authenticated()))return Promise.resolve();
    const epoch=this.epoch;this.status='loading';this.error='';
    this.inflight=Promise.resolve().then(()=>this.mode==='demo'?Object.values(this.readDemo()).map(turnoverSummary):this.listRequest()).then(weeks=>{
      if(epoch!==this.epoch)return;
      const clean=weeks.map(validateTurnoverSummary);
      if(new Set(clean.map(row=>row.id)).size!==clean.length)throw new Error('INVALID_RESPONSE');
      this.weeks=clean.sort((a,b)=>b.start.localeCompare(a.start));this.loaded=true;this.status='ready';
      for(const [id,record] of this.details)if(!this.weeks.some(row=>row.id===id&&row.revision===record.revision))this.details.delete(id);
    }).catch(error=>{if(epoch===this.epoch){this.status='error';this.failure(error);}}).finally(()=>{if(epoch===this.epoch){this.inflight=null;this.emit();}});
    this.emit();return this.inflight;
  }
  async detail(start) {
    const id=`week-${start}`,summary=this.weeks.find(row=>row.id===id),cached=this.details.get(id);
    if(cached&&cached.revision===summary?.revision)return cached;
    if(this.detailJobs.has(id))return this.detailJobs.get(id);
    const epoch=this.epoch;
    const job=Promise.resolve().then(()=>{
      if(this.mode==='demo')return this.readDemo()[id];
      if(!this.authenticated())throw new Error('SIGN_IN_REQUIRED');
      return this.detailRequest(start);
    }).then(value=>{
      const record=validateTurnoverWeek(value,{remote:true});if(record.id!==id)throw new Error('INVALID_RESPONSE');
      if(epoch!==this.epoch)return;
      this.details.set(id,record);
      this.weeks=[...this.weeks.filter(row=>row.id!==id),turnoverSummary(record)].sort((a,b)=>b.start.localeCompare(a.start));this.emit();return record;
    }).catch(error=>{if(epoch===this.epoch){this.failure(error);this.emit();}throw error;}).finally(()=>{if(epoch===this.epoch)this.detailJobs.delete(id);});
    this.detailJobs.set(id,job);return job;
  }
  async save(input) {
    if(this.status!=='ready')throw new Error('TURNOVER_UNAVAILABLE');
    const record=validateTurnoverWeek(input),epoch=this.epoch;this.status='saving';this.error='';this.emit();
    try {
      let saved;
      if(this.mode==='demo') {
        const records=this.readDemo();
        if((records[record.id]?.revision||null)!==record.revision)throw new Error('TURNOVER_CONFLICT');
        saved=validateTurnoverWeek({...record,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()},{remote:true});
        const storage=this.storage();if(!storage)throw new Error('TURNOVER_UNAVAILABLE');
        storage.setItem(turnoverDemoKey,JSON.stringify({...records,[record.id]:saved}));
      } else {
        if(!this.authenticated())throw new Error('SIGN_IN_REQUIRED');
        saved=validateTurnoverWeek(await this.saveRequest(record),{remote:true});if(saved.id!==record.id)throw new Error('INVALID_RESPONSE');
      }
      if(epoch!==this.epoch)return;
      this.details.set(saved.id,saved);this.weeks=[...this.weeks.filter(row=>row.id!==saved.id),turnoverSummary(saved)].sort((a,b)=>b.start.localeCompare(a.start));return saved;
    }catch(error){if(epoch===this.epoch)this.failure(error);throw error;}
    finally{if(epoch===this.epoch){this.status='ready';this.emit();}}
  }
  async month(month) {
    const epoch=this.epoch;
    const records=await Promise.all(monthSources(this.currentWeeks,month).map(week=>this.detail(week.start)));
    if(epoch!==this.epoch)return;
    return monthlyTurnover(records,month);
  }
}
export const turnoverImportStore=new TurnoverImportStore();
