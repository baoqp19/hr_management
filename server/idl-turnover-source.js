import {readSheet} from './google-sheets.js';
import {mapIDLTurnover} from './idl-turnover-mapper.js';

export function idlTurnoverConfig(env=process.env) {
  return {
    spreadsheetId:env.IDL_TURNOVER_SPREADSHEET_ID || '1nuVfdG-PqaEGSdRyKh8b2XCEnLeNCRx7s85GUJ8_bKU',
    sheetName:env.IDL_TURNOVER_SHEET_NAME || 'Trang tính4',
    range:env.IDL_TURNOVER_SHEET_RANGE || 'A1:ZZ30',
  };
}

export async function readIDLTurnover(env,read=readSheet) {
  try {
    return {...mapIDLTurnover(await read(idlTurnoverConfig(env),env)),syncedAt:new Date().toISOString()};
  } catch {
    // A failure in this additional source must not remove IDL recruitment data.
    return {error:'TURNOVER_SOURCE_UNAVAILABLE'};
  }
}
