import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,basename,dirname} from 'node:path';
import * as XLSX from 'xlsx';
import {readTurnoverFile} from '../js/turnover-file-reader.js';
import {detectHeader,mapRoster,organizationGroup,buildTurnoverWeek,turnoverFileDate,turnoverSummary} from '../js/turnover-import-model.js';
import {turnoverRate} from '../js/idl-turnover-data.js';
import {today} from '../js/utils.js';

const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i+=2) {
  if(!['--active','--leavers','--date','--output','--groups'].includes(args[i])||!args[i+1])throw new Error('Use --active FILE --leavers FILE [--date YYYY-MM-DD] [--output FILE] [--groups JSON_FILE]');
  options[args[i].slice(2)]=args[i+1];
}
if(!options.active||!options.leavers)throw new Error('Both --active and --leavers are required.');
const customGroups=options.groups?JSON.parse(await readFile(options.groups,'utf8')):{};
async function roster(path,kind) {
  const file=new File([await readFile(path)],basename(path));
  const parsed=await readTurnoverFile(file,XLSX);
  const candidates=parsed.sheets.map(table=>({table,config:detectHeader(table.rows,kind)})).sort((a,b)=>b.config.score-a.config.score);
  const {table,config}=candidates[0],groups=Object.create(null);
  for(const row of table.rows.slice(config.headerRow+1)) {
    const value=String(row[config.mapping.group]??'').trim();
    groups[value]=customGroups[value]||organizationGroup(value);
  }
  return mapRoster(table,{kind,...config,groups});
}
const active=await roster(options.active,'active'),leavers=await roster(options.leavers,'leavers');
const date=options.date||turnoverFileDate(basename(options.leavers))||turnoverFileDate(basename(options.active))||today();
const record=buildTurnoverWeek({date,active:active.records,leavers:leavers.records,source:{active:basename(options.active),leavers:basename(options.leavers)}});
const output=resolve(options.output||`.local/idl-turnover/${record.id}.json`);
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
const summary=turnoverSummary({...record,revision:'prepared',updatedAt:new Date().toISOString()});
console.log(JSON.stringify({output,start:record.start,end:record.end,records:summary.records,rate:turnoverRate(summary.records.at(-1)),duplicates:active.duplicates+leavers.duplicates},null,2));
