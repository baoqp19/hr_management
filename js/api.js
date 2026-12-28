import { appConfig } from '../config/app.config.js';
import { validateStaffingPeriod } from './staffing-model.js';
import { validateModuleEntry, validateModuleEntries } from './module-model.js';
import {validateRelationsSummary} from './relations-summary-model.js';
import { validateSeedRecord } from './seed-instructors-model.js';
import { validateTrainingPlan } from './training-plan-model.js';
import { validateVisaRecord } from './visa-model.js';
import { validateTurnoverWeek, validateTurnoverSummary } from './turnover-import-model.js';
export class ApiError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}
let cookieSession = false;
export const setSessionAuthenticated = value => { cookieSession = Boolean(value); };
export const hasToken = () => cookieSession;
const authHeaders = () => ({});
function validSession(session) {
  if (session?.authenticated !== true || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) throw new ApiError('INVALID_RESPONSE');
  return session;
}
export async function verifySession(pin, signal) {
  return validSession(await fetchJson('/api/session', { 'Content-Type': 'application/json', 'X-VNHR-Request': '1' }, { method: 'POST', body: JSON.stringify({ pin }), signal }));
}
export async function getSession(signal) { return validSession(await fetchJson('/api/session', {}, { signal })); }
export async function endSession(signal) {
  const result = await fetchJson('/api/session', { 'X-VNHR-Request': '1' }, { method:'DELETE', signal });
  if (result?.signedOut !== true) throw new ApiError('INVALID_RESPONSE');
  return result;
}
async function fetchJson(url, headers = {}, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), appConfig.requestTimeoutMs);
  try {
    const response = await fetch(url, { ...options, headers, signal: options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal, cache: 'no-store', credentials: 'same-origin' });
    let body;
    try { body = await response.json(); }
    catch { throw new ApiError(response.ok ? 'INVALID_RESPONSE' : 'NETWORK', response.status); }
    if (!response.ok) {
      const error = new ApiError(body.code || 'NETWORK', response.status);
      const seconds = Number(response.headers?.get?.('Retry-After'));
      if (error.code === 'PIN_RATE_LIMITED' && Number.isSafeInteger(seconds) && seconds > 0) error.retryAfter = seconds;
      throw error;
    }
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
  } finally { clearTimeout(timer); }
}
export const fetchIDLJobs = () => fetchJson('/api/idl?library=jd');
export async function getRuntimeConfig() {
  try {
    const config = await fetchJson('/api/config');
    if (!['demo', 'live'].includes(config.mode)) throw new ApiError('INVALID_RESPONSE');
    return config;
  } catch (error) {
    // Only an explicit 404 on local static hosting enables the labeled Live Server demo.
    if (error.status === 404 && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return { mode: 'demo', standalone: true };
    throw error;
  }
}
export function validateResponse(data, module) {
  if (data?.source !== 'google-sheets' || data.module !== module || !Array.isArray(data.records) || !Number.isFinite(Date.parse(data.syncedAt))) throw new ApiError('INVALID_RESPONSE');
  for (const row of data.records) {
    if (!row || typeof row.group !== 'string' || !['snapshot', 'daily', 'weekly'].includes(row.rowType) || typeof row.isTotal !== 'boolean') throw new ApiError('INVALID_RESPONSE');
    for (const field of ['budget', 'active', 'demand', 'newHires', 'resignations', 'hired', 'pending', 'processing', 'achievement']) if (row[field] !== null && row[field] !== undefined && (typeof row[field] !== 'number' || !Number.isFinite(row[field]) || row[field] < 0)) throw new ApiError('INVALID_RESPONSE');
  }
  if (module==='idl' && Object.hasOwn(data,'turnover')) {
    const {turnover,...recruitment}=data;
    return recruitment;
  }
  return data;
}
export const fetchWeeklyIDL = () => fetchJson('/api/idl?weekly=1', authHeaders());
export async function fetchRecruitment(module) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  return validateResponse(await fetchJson(`/api/${module}`, authHeaders()), module);
}
export async function fetchRelationsSummary() {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  try {return validateRelationsSummary(await fetchJson('/api/relations-summary'));}
  catch(error){if(error instanceof ApiError)throw error;throw new ApiError('INVALID_RESPONSE');}
}
export async function mutateTask(method, task) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  return fetchJson('/api/tasks', { ...authHeaders(), 'Content-Type': 'application/json', 'X-VNHR-Request': '1' }, { method, body: JSON.stringify(task) });
}
export async function fetchStaffingPeriods() {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/staffing');
  if (!Array.isArray(result.periods)) throw new ApiError('INVALID_RESPONSE');
  try { return result.periods.map(period => validateStaffingPeriod(period, { remote: true })); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function saveStaffingPeriod(period) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/staffing', { 'Content-Type': 'application/json', 'X-VNHR-Request': '1' }, { method: 'PUT', body: JSON.stringify(period) });
  try { return validateStaffingPeriod(result.period, { remote: true }); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export const readWorkBoard = () => fetchJson('/api/work-items');
const talentUrl = '/api/work-items?section=talent';
export const readTalent = () => fetchJson(talentUrl);
export const saveTalent = (rows,revision) => fetchJson(talentUrl,
  {'Content-Type':'application/json','X-VNHR-Request':'1'},
  {method:'PUT',body:JSON.stringify({rows,revision})});
export const saveWorkBoard = (rows,revision) => fetchJson('/api/work-items',
  {'Content-Type':'application/json','X-VNHR-Request':'1'},
  {method:'PUT',body:JSON.stringify({rows,revision})});

export async function fetchModuleEntries() {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/modules');
  try { return validateModuleEntries(result.entries); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function fetchRelationsCases() {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  const result=await fetchJson('/api/relations-cases');
  return result.record;
}
export async function saveRelationsCases(record,previous) {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  // Send only user edits. Unchanged sheet rows remain live on the next refresh.
  const before=new Map(previous.entries.map(row=>[row.id,JSON.stringify(row)]));
  const changes={...record,entries:record.entries.filter(row=>before.get(row.id)!==JSON.stringify(row))};
  const result=await fetchJson('/api/relations-cases',{'Content-Type':'application/json','X-VNHR-Request':'1'},{method:'PUT',body:JSON.stringify(changes)});
  return result.record;
}
export async function fetchTurnoverWeeks() {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  const body=await fetchJson('/api/idl-turnover');
  try {if(!Array.isArray(body.weeks)||body.weeks.length>520)throw new Error();return body.weeks.map(validateTurnoverSummary);}
  catch {throw new ApiError('INVALID_RESPONSE');}
}
export async function fetchTurnoverWeek(start) {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  const body=await fetchJson(`/api/idl-turnover?week=${encodeURIComponent(start)}`);
  try {return validateTurnoverWeek(body.record,{remote:true});}catch {throw new ApiError('INVALID_RESPONSE');}
}
export async function saveTurnoverWeek(record) {
  if(!hasToken())throw new ApiError('SIGN_IN_REQUIRED',401);
  const body=await fetchJson('/api/idl-turnover',{'Content-Type':'application/json','X-VNHR-Request':'1'},{method:'PUT',body:JSON.stringify(record)});
  try {return validateTurnoverWeek(body.record,{remote:true});}catch {throw new ApiError('INVALID_RESPONSE');}
}
export async function fetchSeedInstructors() {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/seed-instructors');
  try { return result.record === null ? null : validateSeedRecord(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
const activityPlanUrl = scope => '/api/training?section=relations-plan' + (scope === 'training' ? '&scope=training' : '');
export const fetchActivityPhotos = (id, scope) => fetchJson(activityPlanUrl(scope) + '&field=photos&id=' + encodeURIComponent(id));
export const saveActivityField = (id, field, value, scope) => fetchJson(
  activityPlanUrl(scope) + '&' + new URLSearchParams({ id, field }),
  { 'Content-Type':'application/json', 'X-VNHR-Request':'1' },
  { method:'PUT', body: JSON.stringify({ [field]: value }) }
);
export const fetchActivityPlan = scope => fetchJson(activityPlanUrl(scope));
export const saveActivityStatus = (id, done, scope) => fetchJson(
  activityPlanUrl(scope) + '&' + new URLSearchParams({ id, done }),
  { 'X-VNHR-Request': '1' }, { method: 'PUT' }
);
export async function fetchTrainingPlan() {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/training-plan');
  try { return result.record === null ? null : validateTrainingPlan(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function saveTrainingPlan(record) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/training-plan', {'Content-Type':'application/json','X-VNHR-Request':'1'}, {method:'PUT',body:JSON.stringify(record)});
  try { return validateTrainingPlan(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function fetchVisas() {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/visas');
  try { return validateVisaRecord(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function saveVisas(record) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/visas', {'Content-Type':'application/json', 'X-VNHR-Request':'1'}, {method:'PUT', body:JSON.stringify(record)});
  try { return validateVisaRecord(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function saveSeedInstructors(record) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/seed-instructors', {'Content-Type':'application/json', 'X-VNHR-Request':'1'}, {method:'PUT', body:JSON.stringify(record)});
  try { return validateSeedRecord(result.record, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function saveModuleEntry(entry) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/modules', {'Content-Type':'application/json', 'X-VNHR-Request':'1'}, {method:'PUT', body:JSON.stringify(entry)});
  try { return validateModuleEntry(result.entry, {remote:true}); }
  catch { throw new ApiError('INVALID_RESPONSE'); }
}
export async function deleteModuleEntry(entry) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  const result = await fetchJson('/api/modules', {'Content-Type':'application/json', 'X-VNHR-Request':'1'}, {method:'DELETE', body:JSON.stringify(entry)});
  if (result?.id !== entry.id) throw new ApiError('INVALID_RESPONSE');
  return result.id;
}
export async function openTaskStream(signal) {
  if (!hasToken()) throw new ApiError('SIGN_IN_REQUIRED', 401);
  let response;
  try { response = await fetch('/api/tasks-stream', { headers: { ...authHeaders(), Accept: 'text/event-stream' }, signal, cache: 'no-store', credentials: 'same-origin' }); }
  catch (error) { if (signal.aborted) throw error; throw new ApiError('NETWORK'); }
  if (!response.ok) {
    let code = 'TASKS_UNAVAILABLE';
    try { code = (await response.json()).code || code; } catch { /* Keep sanitized fallback. */ }
    throw new ApiError(code, response.status);
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) throw new ApiError('INVALID_RESPONSE');
  return response.body;
}
