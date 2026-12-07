export async function readTurnoverFile(file, xlsx=globalThis.XLSX) {
  if(!file || !/\.(xlsx|xls|csv)$/i.test(file.name) || file.size>10*1024*1024)throw new Error('TURNOVER_FILE');
  if(!xlsx)throw new Error('TURNOVER_READER');
  try {
    const bytes=await file.arrayBuffer();
    const workbook=xlsx.read(bytes,{type:'array',raw:true,cellDates:false,sheetRows:50002,cellFormula:false,cellHTML:false,bookVBA:false});
    if(!workbook.SheetNames.length || workbook.SheetNames.length>50)throw new Error();
    const sheets=workbook.SheetNames.map(name=>{
      const sheet=workbook.Sheets[name];
      const range=xlsx.utils.decode_range(sheet['!ref']||'A1');
      if(range.e.c>199 || range.e.r>50000 || sheet['!fullref'] && xlsx.utils.decode_range(sheet['!fullref']).e.r>50000)throw new Error();
      return {name,rows:xlsx.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true}),displayRows:xlsx.utils.sheet_to_json(sheet,{header:1,raw:false,defval:null,blankrows:true}),date1904:Boolean(workbook.Workbook?.WBProps?.date1904)};
    });
    return {name:file.name,sheets};
  } catch {throw new Error('TURNOVER_FILE');}
}
