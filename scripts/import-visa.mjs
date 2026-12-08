// Import the supplied workbook into server-only bootstrap data, never static assets.
import XLSX from 'xlsx';
import {readFile,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {emptyVisaRecord,importVisaTable} from '../js/visa-model.js';
const input=process.argv[2];
if(!input)throw new Error('Usage: node scripts/import-visa.mjs <xlsx>');
const workbook=XLSX.read(await readFile(input),{type:'buffer',cellDates:false,cellHTML:false,cellFormula:false});
const name=workbook.SheetNames.find(name=>name.includes('签证'))||workbook.SheetNames[0];
const sheet=workbook.Sheets[name];
const {rows,skipped,warnings}=importVisaTable({rows:XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null}),displayRows:XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:null}),date1904:Boolean(workbook.Workbook?.WBProps?.date1904)});
const record={...emptyVisaRecord(),rows,source:basename(input)};
await writeFile(new URL('../server/visa-seed.js',import.meta.url),`// Private bootstrap data. Served only through the authenticated visa API.\nexport const visaSeed = ${JSON.stringify(record,null,2)};\n`);
console.log(JSON.stringify({sheet:name,records:rows.length,skipped,warnings,missingExpiry:rows.filter(r=>!r.visaExpiry).length}));
