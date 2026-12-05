import {requireUser,HttpError} from './auth.js';
import {readSheet} from './google-sheets.js';
import {mapRelationsSummary} from './relations-summary-mapper.js';
import {today} from '../js/utils.js';

export function relationsSheetConfig(env=process.env) {
  return {spreadsheetId:env.RELATIONS_SPREADSHEET_ID || '1hIq8gKtcnp_oLs6hhZgYzz9LBK5b0nRfl3lnBBporFE',
    sheetName:env.RELATIONS_SHEET_NAME || 'Trang tính1',range:env.RELATIONS_SHEET_RANGE || 'A1:N5000'};
}
export function createRelationsSummaryHandler(dependencies={}) {
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Cookie');
    if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({code:'METHOD_NOT_ALLOWED'});}
    const env=dependencies.env || process.env;
    try {
      if(env.DATA_MODE!=='live')throw new HttpError(503,'LIVE_MODE_DISABLED');
      await (dependencies.requireUser || requireUser)(req,env);
      const values=await (dependencies.readSheet || readSheet)(relationsSheetConfig(env),env);
      const result=mapRelationsSummary(values,{asOf:(dependencies.today || today)()});
      return res.status(200).json({source:'google-sheets',syncedAt:new Date().toISOString(),...result});
    } catch(error) {
      return res.status(error instanceof HttpError ? error.status : 502).json({code:error instanceof HttpError ? error.code : 'RELATIONS_SOURCE_UNAVAILABLE'});
    }
  };
}
