import {columns,choices} from './talent-stats.js';
import {vi} from './locales/vi.js';

const aliases=new Map([['中文水平',8],['Trình độ tiếng Trung',8],['招聘进度',9],['现居城市',2]]);
columns.forEach((label,i)=>{aliases.set(label,i);aliases.set(vi[label],i);});

export function importTalent(matrix) {
  const heading=matrix.findIndex(row=>row.some(cell=>aliases.get(String(cell).trim())===0));
  if (heading<0) throw new Error('HEADER');
  const indices=matrix[heading].map(cell=>aliases.get(String(cell).trim()));
  if (indices.filter(i=>i!==undefined).length<2) throw new Error('HEADER');
  const rows=[];
  for (const cells of matrix.slice(heading+1)) {
    const row=columns.map(()=>'');
    indices.forEach((i,j)=>{
      if (i===undefined) return;
      const text=String(cells[j]??'').trim();
      if (!text) return;
      const value=choices[i]?choices[i].find(option=>option===text || vi[option]===text):text;
      if (!value || row[i] || value.length>(i===7?3000:i===8?1500:300)) throw new Error('CELL');
      row[i]=value;
    });
    if (row.some(Boolean) && !row.slice(0,9).some(Boolean)) throw new Error('CELL');
    if (row.some(Boolean)) rows.push(row);
  }
  if (!rows.length) throw new Error('EMPTY');
  return rows;
}

export async function readTalentExcel(file) {
  if (file.size>10*1024*1024) throw new Error('SIZE');
  const workbook=window.XLSX.read(await file.arrayBuffer(),{sheets:0,sheetRows:2002});
  const sheet=workbook.Sheets[workbook.SheetNames[0]];
  const range=window.XLSX.utils.decode_range(sheet['!fullref']||sheet['!ref']);
  if (range.e.r>=2002 || range.e.c>=100) throw new Error('SIZE');
  return importTalent(window.XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:''}));
}

export function exportTalentExcel(rows) {
  const {utils,writeFile}=window.XLSX;
  const book=utils.book_new();
  const table=utils.aoa_to_sheet([columns,...rows]);
  table['!cols']=columns.map((_,i)=>({wch:i===7||i===8?42:22}));
  utils.book_append_sheet(book,table,'人才库');
  writeFile(book,'IDL-talent.xlsx');
}
