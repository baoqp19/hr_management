import {fetchRelationsSummary,hasToken} from './api.js';
import {validateRelationsSummary,emptyRelationsWeek} from './relations-summary-model.js';
import {defaultReportWeek} from './report-period.js';
import {today} from './utils.js';

function demoSummary() {
  const asOf=today();
  const row={...emptyRelationsWeek(defaultReportWeek(asOf).start),total:4,complaints:1,consultations:3,
    classification:[{label:'咨询',count:3},{label:'投诉',count:1}],
    businessTypes:[{label:'人事服务',count:2},{label:'行政后勤',count:2}],
    issueTypes:[{label:'系统密码',count:2},{label:'管理方式',count:2}]};
  return {source:'demo',syncedAt:new Date().toISOString(),asOf,invalidDates:0,weeks:[row]};
}

export class RelationsSummaryStore extends EventTarget {
  constructor({fetcher=fetchRelationsSummary,authenticated=hasToken,interval=60000}={}) {
    super();Object.assign(this,{fetcher,authenticated,interval});this.configure({mode:'demo'});
  }
  configure({mode}) {this.mode=mode;this.clear();}
  emit(){this.dispatchEvent(new Event('change'));}
  stop(){this.running=false;clearTimeout(this.timer);}
  clear(){this.stop();this.epoch=(this.epoch || 0)+1;this.data=null;this.loaded=false;this.status='idle';this.error='';this.inflight=null;this.emit();}
  start(){this.running=true;return this.load({refresh:true});}
  load({refresh=false}={}) {
    if(this.inflight)return this.inflight;
    if((this.loaded && !refresh) || !['demo','live'].includes(this.mode) || (this.mode==='live' && !this.authenticated()))return Promise.resolve();
    clearTimeout(this.timer);
    const epoch=this.epoch;this.status='loading';this.error='';this.emit();
    const operation=Promise.resolve().then(()=>this.mode==='demo' ? demoSummary() : this.fetcher()).then(data=>{
      if(epoch!==this.epoch)return;
      this.data=validateRelationsSummary(data,{source:this.mode==='demo' ? 'demo' : 'google-sheets'});this.loaded=true;this.status='ready';
    }).catch(error=>{
      if(epoch!==this.epoch)return;
      this.status='error';this.error=error.code || 'RELATIONS_SOURCE_UNAVAILABLE';
      if(error.status===401)this.dispatchEvent(new Event('auth-expired'));
    }).finally(()=>{
      if(epoch!==this.epoch)return;
      this.inflight=null;this.emit();
      if(this.running)this.timer=setTimeout(()=>this.load({refresh:true}),this.interval);
    });
    this.inflight=operation;return operation;
  }
}
export const relationsSummaryStore=new RelationsSummaryStore();
