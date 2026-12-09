import { trainingPlan2027 } from '../data/training-plan-2027.js';

export const trainingPlanYear = 2027;
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
export function initialTrainingPlan() {
  return {id:'2027',year:trainingPlanYear,revision:null,rows:trainingPlan2027.map(([title,startMonth,endMonth,organizer,notes=''],index)=>({
    id:`training-2027-${index+1}`,title,startMonth,endMonth,organizer,notes,
  }))};
}
export function validateTrainingPlan(input, {remote=false}={}) {
  const rows=input?.rows ?? (remote ? [] : null);
  if (!input || input.id!=='2027' || input.year!==trainingPlanYear || !Array.isArray(rows) || rows.length>100) throw new Error('INVALID_TRAINING_PLAN');
  const ids=new Set();
  const clean=rows.map(row=>{
    if (!row || !validId(row.id) || ids.has(row.id)) throw new Error('INVALID_TRAINING_PLAN');
    ids.add(row.id);
    const result={id:row.id};
    for(const [field,max] of [['title',200],['organizer',100],['notes',2000]]) {
      const value=row[field] ?? (field==='notes' ? '' : null);
      if(typeof value!=='string' || value.length>max || (field!=='notes' && !value.trim()))throw new Error('INVALID_TRAINING_PLAN');
      result[field]=value.trim();
    }
    if(!Number.isInteger(row.startMonth) || !Number.isInteger(row.endMonth) || row.startMonth<1 || row.endMonth>12 || row.startMonth>row.endMonth)throw new Error('INVALID_TRAINING_PLAN');
    return {...result,startMonth:row.startMonth,endMonth:row.endMonth};
  });
  const revision=input.revision ?? null;
  if(revision!==null && !validId(revision))throw new Error('INVALID_TRAINING_PLAN');
  if(remote && (!revision || typeof input.updatedAt!=='string' || !Number.isFinite(Date.parse(input.updatedAt))))throw new Error('INVALID_TRAINING_PLAN');
  return {id:'2027',year:trainingPlanYear,rows:clean,revision,...(remote ? {updatedAt:input.updatedAt} : {})};
}
