import {readTurnoverFile} from './turnover-file-reader.js';
import {mapCasesTable} from './relations-cases-model.js';
export async function readRelationsFile(file,xlsx=globalThis.XLSX) {
  const workbook=await readTurnoverFile(file,xlsx);
  const entries=[];
  for(const sheet of workbook.sheets) {
    try {entries.push(...mapCasesTable(sheet.rows,{date1904:sheet.date1904}));}
    catch(error){if(error.message!=='RELATIONS_FILE_HEADER')throw error;}
  }
  if(!entries.length || new Set(entries.map(row=>row.id)).size!==entries.length)throw new Error('RELATIONS_FILE_HEADER');
  return {entries,source:file.name,revision:null};
}
