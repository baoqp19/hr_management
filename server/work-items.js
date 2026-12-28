import { randomUUID } from 'node:crypto';
import { validWorkOwners } from '../js/work-items-owners.js';
import { HttpError, requireUser } from './auth.js';
import { taskDatabaseUrl, databaseAccessToken } from './task-database.js';

export const members = new Map([
  ['阿德','Ducky_Fan@casetekcorp.com'],
  ['庆璃','Bella_Lyn@casetekcorp.com'],
  ['秋梅','Qiu_Mei@intra.casetekcorp.com'],
  ['茂丹','maodan_wang@casetekcorp.com'],
  ['英诗','Shopie_Tho@casetekcorp.com'],
]);

export function validateRows(rows) {
  const invalid = () => { throw new HttpError(400,'INVALID_WORK_ITEMS'); };
  if (!Array.isArray(rows) || rows.length > 500) invalid();
  return rows.map(row => {
    if (!row) invalid();
    const { project, content, owner, date, progress } = row;
    if (typeof project !== 'string' || !project.trim() || project.length > 160 ||
        typeof content !== 'string' || !content.trim() || content.length > 2000 ||
        !validWorkOwners(owner,members) ||
        !Number.isInteger(progress) || progress < 0 || progress > 100 ||
        typeof date !== 'string' || (date && (!/^\d{4}-\d\d-\d\d$/.test(date) ||
          !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date))) invalid();
    return {project,content,owner,date,progress};
  });
}

export async function database(env, {collection='workItems',validate=validateRows,initial=[]}={}) {
  const origin = taskDatabaseUrl(env);
  const token = await databaseAccessToken(env);
  async function call(path, value, etag) {
    const response = await fetch(origin + '/vnhr/' + collection + '/' + path + '.json', {
      method: value === undefined ? 'GET' : 'PUT',
      headers: {Authorization:'Bearer '+token, 'Content-Type':'application/json',
        ...(etag ? {'If-Match':etag} : {'X-Firebase-ETag':'true'})},
      body: JSON.stringify(value), signal:AbortSignal.timeout(8000), redirect:'error',
    });
    if (response.status === 412) throw new HttpError(409,'WORK_CONFLICT');
    if (!response.ok) throw new Error('DATABASE');
    return response;
  }
  return {
    async read() {
      const response = await call('board');
      const value = await response.json();
      const etag = response.headers.get('etag');
      if (!etag || (value !== null && typeof value?.revision !== 'string')) throw new Error('DATABASE');
      // Firebase omits empty arrays.
      return {rows:validate(value === null ? initial : value.rows ?? []),revision:value?.revision ?? null,etag};
    },
    async save(rows,revision,etag) { await call('board',{rows,revision},etag); },
    async claim(day,index) {
      try { await call('dispatch/'+day+'/'+index,true,'null_etag'); return true; }
      catch (error) { if (error.status === 409) return false; throw error; }
    },
  };
}

export function workHandler({env=process.env,authorize=requireUser,connect=database,boardConfig}={}) {
  return async (req,res) => {
    res.setHeader('Cache-Control','private, no-store');
    try {
      if (!['GET','PUT'].includes(req.method)) throw new HttpError(405,'METHOD');
      if (env.DATA_MODE !== 'live') throw new HttpError(503,'LIVE_MODE_DISABLED');
      await authorize(req,env);
      const db = await connect(env,boardConfig);
      const board = await db.read();
      if (req.method === 'GET') return res.status(200).json({rows:board.rows,revision:board.revision});
      if (req.headers['x-vnhr-request'] !== '1') throw new HttpError(403,'FORBIDDEN');
      let body = req.body;
      if (body === undefined) {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4000000) throw new HttpError(413,'TOO_LARGE');
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks);
      }
      if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body));
      if (body?.revision !== board.revision) throw new HttpError(409,'WORK_CONFLICT');
      const revision = randomUUID();
      await db.save((boardConfig?.validate ?? validateRows)(body.rows),revision,board.etag);
      return res.status(200).json({revision});
    } catch (error) {
      if (error instanceof HttpError) return res.status(error.status).json({code:error.code});
      return res.status(503).json({code:'WORK_UNAVAILABLE'});
    }
  };
}
