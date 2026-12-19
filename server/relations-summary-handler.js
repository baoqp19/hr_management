import {requireUser,HttpError} from './auth.js';
import {readSheet} from './google-sheets.js';
import {mapRelationsSummary} from './relations-summary-mapper.js';
import {today} from '../js/utils.js';

const sheetId='1hIq8gKtcnp_oLs6hhZgYzz9LBK5b0nRfl3lnBBporFE';
export function relationsSheetConfig(env=process.env) {
  return {spreadsheetId:env.RELATIONS_SPREADSHEET_ID || sheetId,
    sheetName:env.RELATIONS_SHEET_NAME || 'Trang tính1',range:env.RELATIONS_SHEET_RANGE || 'A1:N5000'};
}
// Only the shared gid=0 tab can use the read-only export without service credentials.
export async function readRelationsSheet(config,env) {
  if(env.GOOGLE_SERVICE_ACCOUNT_EMAIL || env.GOOGLE_PRIVATE_KEY || config.spreadsheetId!==sheetId ||
    config.sheetName!=='Trang tính1' || config.range!=='A1:N5000')return readSheet(config,env);
  const XLSX=await import('xlsx');
  const response=await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&gid=0`,
    {signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!response.ok)throw new Error('RELATIONS_SOURCE_UNAVAILABLE');
  const book=XLSX.read(await response.arrayBuffer(),{sheets:config.sheetName,sheetRows:5000,cellFormula:false,cellHTML:false});
  const sheet=book.Sheets[config.sheetName];
  if(!sheet)throw new Error('RELATIONS_HEADER_MISSING');
  return XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,range:config.range,blankrows:false});
}
export function createRelationsSummaryHandler(dependencies={}) {
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Cookie');
    if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({code:'METHOD_NOT_ALLOWED'});}
    const env=dependencies.env || process.env;
    try {
      if(env.DATA_MODE!=='live')throw new HttpError(503,'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req,env);
      const values=await (dependencies.readSheet || readRelationsSheet)(relationsSheetConfig(env),env);
      const result=mapRelationsSummary(values,{asOf:(dependencies.today || today)()});
      return res.status(200).json({source:'google-sheets',syncedAt:new Date().toISOString(),...result});
    } catch(error) {
      return res.status(error instanceof HttpError ? error.status : 502).json({code:error instanceof HttpError ? error.code : 'RELATIONS_SOURCE_UNAVAILABLE'});
    }
  };
}
