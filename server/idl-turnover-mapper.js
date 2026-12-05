const text=value=>String(value ?? '').normalize('NFKC').trim();
const groupName=value=>({'BU1':'BU1','BU3':'BU3','周边':'周边','周边单位':'周边','合计':'合计','总计':'合计'}[text(value)]);
const week=value=>/^WK(?:0?[1-9]|[1-4]\d|5[0-3])$/i.test(text(value));
const count=value=>{
  if (text(value)==='') return null;
  const numeric=typeof value === 'number' ? value : /^\d+$/.test(text(value)) ? Number(text(value)) : NaN;
  return Number.isSafeInteger(numeric) && numeric>=0 && numeric<=1000000 ? numeric : null;
};

// Sheet 4 has merged BU labels and a pair of 在职/离职 rows per BU.
// The newest period is the rightmost populated week, not the largest week
// number: this also works when the source crosses from WK52 to WK01.
export function mapIDLTurnover(values) {
  const headerIndex=values.findIndex(row=>text(row[0])==='单位' && text(row[1])==='情况' && row.some(week));
  if (headerIndex<0) throw new Error('TURNOVER_HEADER_MISSING');
  const header=values[headerIndex];
  const rows=new Map();
  let group;
  for (const row of values.slice(headerIndex+1)) {
    if (text(row[0])) group=groupName(row[0]);
    const metric=text(row[1]);
    if (!group || !['在职','离职'].includes(metric)) continue;
    const key=`${group}:${metric}`;
    if (rows.has(key)) throw new Error('TURNOVER_DUPLICATE_ROW');
    rows.set(key,row);
  }
  const columns=header.flatMap((value,index)=>week(value) ? [index] : []);
  const column=columns.findLast(index=>[...rows.values()].some(row=>text(row[index])!==''));
  if (column===undefined) return {period:null,records:[],warnings:[]};
  const warnings=new Set();
  const read=(group,metric)=>{
    const raw=rows.get(`${group}:${metric}`)?.[column];
    const value=count(raw);
    if (text(raw)!=='' && value===null) warnings.add('INVALID_TURNOVER_VALUE');
    if (value===null) warnings.add('INCOMPLETE_TURNOVER_PERIOD');
    return value;
  };
  return {
    period:text(header[column]).toUpperCase(),
    records:['BU1','BU3','周边','合计'].map(group=>({group,isTotal:group==='合计',active:read(group,'在职'),resignations:read(group,'离职')})),
    warnings:[...warnings],
  };
}
