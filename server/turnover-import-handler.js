import { randomUUID } from 'node:crypto';
import { requireUser, HttpError } from './auth.js';
import { taskDatabaseUrl, databaseAccessToken } from './task-database.js';
import { validTurnoverDate, validateTurnoverWeek, turnoverSummary } from '../js/turnover-import-model.js';

export function createTurnoverDatabase(env=process.env, dependencies={}) {
  const origin=taskDatabaseUrl(env),request=dependencies.fetch||fetch;
  const token=dependencies.accessToken||(()=>databaseAccessToken(env));
  async function call(id='',options={}) {
    if(id&&!/^week-20\d{2}-\d{2}-\d{2}$/.test(id))throw new HttpError(400,'INVALID_TURNOVER_WEEK');
    const res=await request(`${origin}/vnhr/idlTurnoverWeeks${id?`/${id}`:''}.json`,{...options,headers:{Authorization:`Bearer ${await token()}`,...options.headers},signal:AbortSignal.timeout(15000),redirect:'error'});
    if(res.status===412)throw new HttpError(409,'TURNOVER_CONFLICT');
    if(!res.ok)throw new HttpError(503,'TURNOVER_UNAVAILABLE');
    return res;
  }
  return {
    async list() {
      const value=await (await call()).json();
      if(value===null)return [];
      if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>520)throw new HttpError(503,'TURNOVER_UNAVAILABLE');
      return Object.entries(value).map(([id,row])=>{if(row?.id!==id)throw new Error();return turnoverSummary(row);}).sort((a,b)=>b.start.localeCompare(a.start));
    },
    async get(id) {
      const res=await call(id,{headers:{'X-Firebase-ETag':'true'}}),value=await res.json(),etag=res.headers.get('etag');
      if(!etag||(value&&value.id!==id))throw new HttpError(503,'TURNOVER_UNAVAILABLE');
      return {record:value===null?null:validateTurnoverWeek(value,{remote:true}),etag};
    },
    async put(record,etag) {await call(record.id,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify(record)});},
  };
}
async function bodyJson(req) {
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new HttpError(415,'INVALID_TURNOVER_WEEK');
  let body=req.body;
  if(body===undefined) {
    const chunks=[];let size=0;
    for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>2*1024*1024)throw new HttpError(413,'TURNOVER_TOO_LARGE');chunks.push(Buffer.from(chunk));}
    body=Buffer.concat(chunks).toString('utf8');
  }
  try {
    if(typeof body==='string'||Buffer.isBuffer(body))body=JSON.parse(String(body));
    if(Buffer.byteLength(JSON.stringify(body))>2*1024*1024)throw new HttpError(413,'TURNOVER_TOO_LARGE');
    return validateTurnoverWeek(body);
  }catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'INVALID_TURNOVER_WEEK');}
}
export function createTurnoverImportHandler(dependencies={}) {
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Cookie');
    if(!['GET','PUT'].includes(req.method)){res.setHeader('Allow','GET, PUT');return res.status(405).json({code:'METHOD_NOT_ALLOWED'});}
    try {
      const env=dependencies.env||process.env;
      if(env.DATA_MODE!=='live')throw new HttpError(503,'LIVE_MODE_DISABLED');
      await (dependencies.requireUser||requireUser)(req,env);
      const database=dependencies.database||createTurnoverDatabase(env);
      if(req.method==='GET') {
        const week=req.query?.week??new URL(req.url||'/api/idl-turnover','http://localhost').searchParams.get('week');
        if(week===null||week===undefined)return res.status(200).json({weeks:await database.list()});
        if(!validTurnoverDate(week))throw new HttpError(400,'INVALID_TURNOVER_WEEK');
        const {record}=await database.get(`week-${week}`);
        if(!record)throw new HttpError(404,'TURNOVER_NOT_FOUND');
        return res.status(200).json({record:validateTurnoverWeek(record,{remote:true})});
      }
      const input=await bodyJson(req),previous=await database.get(input.id);
      if((previous.record?.revision||null)!==input.revision)throw new HttpError(409,'TURNOVER_CONFLICT');
      const record=validateTurnoverWeek({...input,revision:randomUUID(),updatedAt:new Date((dependencies.now||Date.now)()).toISOString()},{remote:true});
      await database.put(record,previous.etag);
      return res.status(previous.record?200:201).json({record});
    }catch(error){const failure=error instanceof HttpError?error:new HttpError(503,'TURNOVER_UNAVAILABLE');return res.status(failure.status).json({code:failure.code});}
  };
}
