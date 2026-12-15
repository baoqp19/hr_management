import * as XLSX from 'xlsx';

const source = 'https://docs.google.com/spreadsheets/d/1yEd4cPF_VFZ9ilAwrGkRWxYCkr_o4N6LNKdgN_0leaU/export?format=xlsx';
const fields = ['directHires','dispatchHires','laborHires'];
const sum = values => values.every(Number.isFinite) ? values.reduce((a,b) => a+b, 0) : null;

export function weeklyIDL(rows) {
  const projects = ['A','S'].map(name => {
    const start = rows.findIndex(row => [name+'项目',name+'专案'].includes(row[0]?.trim?.()));
    if (start < 0) throw Error('Missing project');
    const block = [];
    for (let i=start; i<rows.length && (i===start || !rows[i][0]); i++) block.push(rows[i]);
    const demand = block.find(row => row[1] === '需求');
    const channels = ['直招','派遣','劳务'].map(label => block.find(row => row[2] === label));
    if (!demand || channels.includes(undefined)) throw Error('Missing metric');
    return {group:name+'专案', demand, channels};
  });
  const starts = rows[1].flatMap((value,i) => /^WK\d+$/i.test(value) ? [i] : []);
  return starts.map((start,index) => {
    const end = starts[index+1] ?? rows[0].length;
    const records = projects.map(({group,demand,channels}) => {
      const result = {group, demand:demand.slice(start,end).filter(Number.isFinite).at(-1) ?? null};
      const days = [];
      for (let i=start;i<end;i++) if (channels.some(row => Number.isFinite(row[i]))) days.push(i);
      channels.forEach((row,j) => {
        const counts = days.map(i => row[i]).filter(Number.isFinite);
        result[fields[j]] = counts.length ? sum(counts) : null;
      });
      // Older weeks only record 劳务. Count recorded hires while leaving absent channels blank.
      result.hired = days.length ? sum(fields.map(key => result[key] ?? 0)) : null;
      return result;
    });
    const total = {group:'合计',isTotal:true};
    for (const key of ['demand','hired',...fields]) total[key] = sum(records.map(row => row[key]));
    return {label:rows[1][start]+' · '+rows[0][start]+' – '+rows[0][end-1],records:[...records,total]};
  }).filter(week => week.records.some(row => row.hired !== null || row.demand !== null));
}

export async function readWeeklyIDL() {
  const response = await fetch(source,{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('Sheet unavailable');
  const book = XLSX.read(await response.arrayBuffer());
  const sheet = book.Sheets[book.SheetNames.find(name => name.trim() === '人力')];
  if (!sheet) throw Error('Missing sheet');
  return weeklyIDL(XLSX.utils.sheet_to_json(sheet,{header:1,defval:null}));
}
