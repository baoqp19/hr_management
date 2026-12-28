export const columns=['姓名','联系电话','所在地区','应聘岗位','学历','专业','工作年限','核心技能/专业特长','外语能力及证书','当前进度','在看机会','海外背景'];
const flags=['是','否'];
export const choices={9:['面试中','待入职','已入职','备选库','NG','已离职'],10:flags,11:flags};
export const padRow=row=>columns.map((_,i)=>row[i]??'');
const bands=['3年以下','3–5年','5–8年','8–10年','10年以上'];
const degrees=[
  ['博士',/博士|tiến sĩ|ph\.?d\b|doctorate|박사/i],
  ['硕士',/硕士|碩士|thạc sĩ|master\b|\b(?:MBA|MSc)\b|석사/i],
  ['本科',/本科|学士|學士|cử nhân|kỹ sư|bachelor|\bBSc\b|학사/i],
  ['大专',/大专|大專|cao đẳng|associate degree/i],
  ['中专',/中专|trung cấp/i],
  ['高中',/高中|THPT|trung học phổ thông|high school|고등학교/i],
];

function education(value) {
  if (!value) return '未填写';
  const degree=degrees.find(([,pattern])=>pattern.test(value));
  if (degree) return degree[0];
  // A school name alone doesn't establish a completed qualification.
  return /^(大学|大學|đại học|university|대학교)$/i.test(value.trim())?'本科':'其他';
}

export function yearsOf(value) {
  const s=value.trim().replace(/(\d),(\d)/g,'$1.$2');
  if (/(?:19|20)\d{2}年|\d\s*[-–~]\s*\d/.test(s)) return null;
  const year=s.match(/(?<![\d.])(\d{1,2}(?:\.\d+)?)\+?\s*(?:年|năm|years?|yrs?|년)/i);
  const month=s.match(/(?<!\d)(\d{1,3})\s*(?:个月|月|tháng|months?|개월)/i);
  if (year||month) return Number(year?.[1]||0)+Number(month?.[1]||0)/12;
  const number=s.match(/^(\d{1,2}(?:\.\d+)?)(?:$|[\p{L}])/u);
  return number?Number(number[1]):null;
}

function rank(values) {
  const counts=new Map();
  for (const raw of values) {
    const key=raw.toLowerCase();
    if (!counts.has(key)) counts.set(key,[raw,0]);
    counts.get(key)[1]++;
  }
  return [...counts.values()].sort((a,b)=>b[1]-a[1]);
}

export function talentStats(rows) {
  const total=rows.length;
  const educationCounts=rank(rows.map(row=>education(row[4])));
  const graduates=educationCounts.reduce((sum,[degree,count])=>sum+(['博士','硕士','本科'].includes(degree)?count:0),0);
  const years=rows.map(row=>yearsOf(row[6])).filter(n=>n!==null);
  const distribution=bands.map(label=>[label,0]);
  for (const n of years) distribution[n<3?0:n<5?1:n<8?2:n<10?3:4][1]++;
  const tags=rows.flatMap(row=>{
    const unique=new Map();
    for (const item of row[7].split(/[\n,，、;；|•]+/)) {
      const tag=item.trim();
      if (tag) unique.set(tag.toLowerCase(),tag);
    }
    return [...unique.values()];
  });
  const metric=(i,accepted)=>rows.some(row=>row[i])?rows.filter(row=>accepted.includes(row[i])).length:null;
  return {
    total,graduates,educationCounts,distribution,knownYears:years.length,
    average:years.length?(years.reduce((sum,n)=>sum+n,0)/years.length).toFixed(1):null,
    progress:rank(rows.map(row=>row[9]||'未填写')),
    recontact:metric(9,['备选库','NG','已离职']),looking:metric(10,['是']),overseas:metric(11,['是']),
    roles:rank(rows.map(row=>row[3].trim()).filter(Boolean)).slice(0,10),
    skills:rank(tags).slice(0,12),
    cities:rank(rows.map(row=>row[2].trim()).filter(Boolean)),
  };
}
