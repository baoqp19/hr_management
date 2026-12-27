import * as XLSX from 'xlsx';

import { manpowerSheetId } from '../config/sheets.config.js';

const source = `https://docs.google.com/spreadsheets/d/${manpowerSheetId}/export?format=xlsx`;

export async function readManpowerSheet() {
  const response = await fetch(source,{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('Sheet unavailable');
  const book = XLSX.read(await response.arrayBuffer());
  const sheet = book.Sheets[book.SheetNames.find(name => name.trim() === '人力')];
  if (!sheet) throw Error('Missing sheet');
  return XLSX.utils.sheet_to_json(sheet,{header:1,defval:null});
}
