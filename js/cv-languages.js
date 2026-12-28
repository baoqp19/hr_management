const languages = [
  ['Tiếng Anh', /tiếng anh|anh ngữ|english|英语|英文|英語|영어/iu, /IELTS|TOEIC|TOEFL|VSTEP|Cambridge|Linguaskill|PTE Academic|APTIS/iu],
  ['Tiếng Trung', /tiếng (?:trung(?: quốc)?|hoa)|trung văn|hán ngữ|mandarin|chinese|中文|汉语|漢語|华语|중국어/iu, /HSKK?|TOCFL|BCT/iu],
  ['Tiếng Hàn', /tiếng hàn(?: quốc)?|hàn ngữ|korean|韩语|韩文|韓語|한국어/iu, /(?:EPS[- ]?)?TOPIK|KLAT/iu],
  ['Tiếng Nhật', /tiếng nhật|japanese|日语|日本語|일본어/iu, /JLPT|J\.TEST/iu],
];
// Keep Latin words intact, but allow Chinese labels to touch a certificate (中文HSK5).
const tokens = new RegExp('(?<![a-z])(?:'+languages.flatMap(([,name,cert])=>[name.source,cert.source]).join('|')+')(?![a-z](?<=[a-z]{2}))','giu');
const rating = /^(?:[abc][12]\b|[1-9](?:[.,]\d+)?\s*(?:\/\s*\d+|级|급)|giao tiếp|lưu loát|thành thạo|đọc|nghe|viết|cơ bản|trung (?:bình|cấp)|sơ cấp|cao cấp|khá|tốt|bản ngữ|fluent|native|beginner|basic|intermediate|advanced|proficient|conversational|business|level|upper.intermediate|初级|中级|高级|流利|熟练|良好|一般|日常|听说|正常|母语|초급|중급|고급)/iu;
const clean=s=>s.trim().replace(/^[\s:：,，;；/、–—-]+|[\s,，;；/、–—-]+$/gu,'').trim();

export function languageCollector() {
  const groups = new Map();
  let last;
  const add=(index,value)=>{
    if (!groups.has(index)) groups.set(index,new Set());
    const values=groups.get(index);
    if (value && ![...values].some(v=>v.toLowerCase()===value.toLowerCase())) values.add(value);
    last=index;
  };
  function scan(line,inSection) {
    if (inSection) {
      line=line.replace(/(^|[,;:/]\s*|\s+)(Anh|Trung|Hàn|Nhật)(?=$|[:：,;/]|\s+(?!cấp|bình))/gu,
        (all,prefix,lang,offset)=> offset && /tiếng\s*$/iu.test(line.slice(0,offset)) ? all : prefix+'Tiếng '+lang);
    }
    const matches=[...line.matchAll(tokens)];
    if (!matches.length) {
      if (last!==undefined && (rating.test(line) || /^\d{1,3}(?:[.,]\d)?(?:\s*\/\s*\d+)?$/.test(line))) {
        add(last,line);
        return true;
      }
      last=undefined;
      return false;
    }
    let found=false;
    for (const [i,match] of matches.entries()) {
      const token=match[0];
      const index=languages.findIndex(([,name,cert])=>name.test(token)||cert.test(token));
      const [,name,cert]=languages[index];
      const before=clean(line.slice(0,match.index));
      const after=clean(line.slice(match.index+token.length,matches[i+1]?.index))
        .replace(/^(?:level|proficiency|水平|能力|等级)\s*[:：]\s*/iu,'')
        .replace(/^[（(](.*)[）)]$/u,'$1').replace(/^[（(]$|^[）)]$/gu,'').trim();
      if (cert.test(token)) {
        if (/mục tiêu|target|dự kiến|đang ôn|preparing for|计划考/iu.test(before)) continue;
        let detail=after.split(/[,;]\s+(?=[\p{L}])/u)[0];
        if (!/[（(]/u.test(detail)) detail=detail.replace(/[）)]$/u,'');
        add(index,token + (detail ? (/^\d/.test(detail) && /^\d/.test(line.slice(match.index+token.length))?'':' ')+detail : ''));
        found=true;
      } else if (name.test(token) && (inSection || !before || i>0 || rating.test(after) || rating.test(before))) {
        if (/^(?:language and literature|翻译|教师|专业|系|translator|teacher|interpreter|biên dịch|phiên dịch|thương mại)/iu.test(after) && !inSection) continue;
        const level=after.replace(/[（(]$/u,'').trim() || (rating.test(before) && !i ? before : '');
        add(index,level);
        found=true;
      }
    }
    return found;
  }
  function format() {
    return [...groups].map(([i,values])=>{
      const [name,,cert]=languages[i];
      const details=[...values].join(', ');
      if (!details) return name;
      return groups.size===1 && values.size===1 && cert.test(details) ? details : name+': '+details;
    }).join('\n');
  }
  return {scan,format,reset(){last=undefined;}};
}
