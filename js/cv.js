import { candidateName } from './cv-name.js';
import { languageCollector } from './cv-languages.js';

// Match aliases without accents, then slice the original so values retain spelling.
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const labels = {
  viet:'ten tieng viet|ho ten tieng viet|vietnamese name|越南语姓名|越南姓名|越文名|越南名|越南文姓名|越文姓名|越南语名|越南名字|베트남 이름',
  name:'ho ten ung vien|ho (?:va )?ten|ten ung vien|full name|candidate name|name|中文姓名|中文名|姓名|名字|성명|이름',
  phone:'so dien thoai(?: lien he)?|dien thoai|sdt|di dong|mobile(?: phone)?|phone(?: number)?|tel(?:ephone)?|联系电话|手机(?:号码|号)?|电话|联系方式|연락처|전화번호|휴대폰',
  location:'dia chi(?: hien tai| lien he| thuong tru)?|noi o(?: hien tai)?|khu vuc|noi cu tru|current (?:location|address)|location|address|residence|所在地区|所在城市|现居住地|现居地|现住址|居住地|地址|주소|거주지',
  hometown:'que quan|nguyen quan|hometown|籍贯|家乡',
  role:'vi tri (?:ung tuyen|mong muon|du tuyen)|chuc danh ung tuyen|cong viec mong muon|ung tuyen|position applied for|desired position|applying for|target position|应聘岗位|应聘职位|求职意向|意向岗位|期望职位|지원분야|지원직무',
  title:'job title|position|vi tri|chuc danh|岗位|职位|직무',
  education:'trinh do (?:hoc van|chuyen mon)|qua trinh hoc tap|hoc van|bang cap|dao tao|educational background|education(?: history)?|qualifications|degree|教育背景|教育经历|最高学历|学历|学位|毕业院校|学校|학력사항|학력|학위|학교',
  major:'chuyen nganh|nganh hoc|nganh|major|field of study|specialization|所学专业|专业名称|专业|전공',
  experience:'(?:tong )?so nam kinh nghiem|kinh nghiem(?: lam viec| cong tac)?|years of experience|(?:(?:professional|work|working) )?experience|employment history|工作年限|工作经历|工作经验|工龄|경력사항|경력',
  skills:'ky nang(?: chuyen mon| chinh / chuyen mon| chinh| mem| nghe nghiep)?|chuyen mon|(?:core |technical |professional |soft )?skills|competencies|核心技能/专业特长|核心技能|专业技能|专业特长|技能|特长|보유기술|기술',
  languages:'ngoai ngu|trinh do ngoai ngu|ngon ngu|(?:foreign )?languages?(?: skills| proficiency)?|外语水平|语言能力|语言技能|语言|외국어|어학능력',
  certificates:'chung chi(?: va giai thuong)?|chung nhan|certifications?|certificates?|licenses|证书|资格证书|자격증',
  stop:'muc tieu(?: nghe nghiep)?|thong tin ca nhan|so thich|lien he|nguoi tham chieu|hoat dong|du an|gioi thieu|references?|interests|projects|contact(?: information)?|summary|personal information|objective|自我评价|个人信息|项目经历|兴趣爱好|자기소개',
};
const labelList=Object.entries(labels).map(([key,pattern])=>[key,new RegExp('^(?:'+pattern+')(?:\\s*[:：–—-]\\s*|\\s+|$)','u')]);
const inline=new RegExp('(?:^|\\s+)(?:'+Object.values(labels).join('|')+')\\s*[:：]','gu');
const phone=/(?<!\d)(?:(?:\+?84[ .-]?|0)?[35789](?:[ .-]?\d){8}|(?:\+86[ -]?)?1[3-9]\d{9}|(?:\+82[ -]?|0)10[ -]?\d{4}[ -]?\d{4})(?!\d)/u;
const duration=/(?<!\d)\d{1,2}(?:[.,]\d+)?\+?\s*(?:năm(?:\s+\d+\s+tháng)?|years?|yrs?|年|년)(?:\s+(?:kinh nghiệm|of experience)|工作经验)?/iu;
const school=/đại học|cao đẳng|học viện|trung cấp|trung học phổ thông|THPT|university|college|institute of|high school|大学|学院|大學|中专|高中|대학교|고등학교/iu;
const degree=/thạc sĩ|tiến sĩ|cử nhân|bachelor(?:'s)?|master(?:'s)?|doctorate|\b(?:MBA|BSc|MSc|Ph\.?D)\b|本科|大专|硕士|博士|学士|학사|석사|박사/iu;
const job=/^(?:kỹ sư|nhân viên|chuyên viên|quản lý|trưởng phòng|kế toán|phiên dịch|lập trình viên|(?:senior |junior )?(?:QA|QC|CNC|IT|QE|PE|HR|PM)\b)|(?:engineer|accountant|developer|manager|specialist|工程师|会计|翻译|主管|经理|엔지니어)$/iu;
const ignore=/^(?:email|e-mail|ngay sinh|gioi tinh|date of birth|dob|gender|nationality|quoc tich|tinh trang hon nhan|cccd|cmnd|id|website|邮箱|性别|出生|身份证|年龄|생년월일|성별)(?:\s|[:：]|$)/iu;
const dateOnly=/^[\d\s./年年月–—-]+(?:present|nay|hiện tại|至今)?$/iu;

function linesOf(text) {
  const out=[];
  for (const raw of text.normalize('NFC').split(/[\r\n|\t•▪●◆]+/u)) {
    const line=raw.trim().replace(/^[\-–·*]\s*/,'').replace(/\s+/g,' ');
    if (!line) continue;
    // Only the Vietnamese diacritics above are folded for label matching.
    let start=0;
    for (const m of fold(line).matchAll(inline)) {
      if (m.index>start) out.push(line.slice(start,m.index).trim());
      start=m.index;
    }
    out.push(line.slice(start).trim());
  }
  return out;
}

function add(list,value) {
  value=value.trim().replace(/^[：:–—-]\s*/,'');
  if (value && !dateOnly.test(value) && !list.some(v=>fold(v)===fold(value))) list.push(value);
}

function workMonths(lines) {
  // Count overlapping roles once. Only use explicit month/year ranges in employment history.
  const months=new Set();
  const date=String.raw`(?:(\d{1,2})[./-]((?:19|20)\d{2})|((?:19|20)\d{2})[./年-](\d{1,2})月?)`;
  const range=new RegExp(date+'\\s*(?:[-–—~至]|to|đến)\\s*(?:'+date+'|(?:hiện tại|nay|present|current|今|现在|현재))','iu');
  const now=new Date();
  for (const line of lines) {
    const m=line.match(range);
    if (!m) continue;
    const a=Number(m[1]||m[4]), b=Number(m[5]||m[8]||now.getMonth()+1);
    if (a<1||b<1||a>12||b>12) continue;
    const first=Number(m[2]||m[3])*12+a, last=Number(m[6]||m[7]||now.getFullYear())*12+b;
    for (let month=first;month<=last;month++) months.add(month);
  }
  const n=months.size;
  return [n>=12 && Math.floor(n/12)+' năm',n%12 && n%12+' tháng'].filter(Boolean).join(' ');
}

export function extractCV(text) {
  const rows=linesOf(text), names=[], schools=[], majors=[], skills=[], jobs=[];
  const languages=languageCollector();
  let afterSchool=false;
  let section='', pending='', phoneNumber='', location='', hometown='', role='', title='', experience='';
  for (const [i,line] of rows.entries()) {
    const normal=fold(line);
    if (ignore.test(normal) || /^(?:https?:|www\.|\S+@\S+)/i.test(line)) {pending='';languages.reset();continue;}
    const label=labelList.find(([,re])=>re.test(normal));
    const value=label ? line.slice(normal.match(label[1])[0].length).trim() : line;
    const key=label?.[0] || pending;
    const nextToSchool=afterSchool;
    afterSchool=false;
    pending='';
    if (label) languages.reset();
    if (label && !['major','title'].includes(key)) section=key;
    if (label && !value) {
      if (!['languages','certificates','stop','experience','education','skills'].includes(key)) pending=key;
      continue;
    }
    if (key==='viet'||key==='name') {
      names.push({value,explicit:true,vietnamese:key==='viet'});
      continue;
    }
    if (key==='phone' && /^\+?[\d ().-]+$/.test(value) && /^\d{9,15}$/.test(value.replace(/\D/g,''))) {
      phoneNumber=value;
      continue;
    }
    const number=line.match(phone)?.[0];
    if (number) phoneNumber ||= number;
    if (key==='location') {location ||= value;continue;}
    if (key==='hometown') {hometown ||= value;continue;}
    if (key==='role') {role ||= value;continue;}
    if (key==='title' && section!=='experience') {title ||= value;continue;}
    if (key==='major') {add(majors,value);continue;}
    if (key==='stop' && label) continue;
    if (!key && i<10 && !number && !school.test(value) && !job.test(value) && !['education','experience','skills','languages','certificates'].includes(section)) {
      names.push({value,header:true});
    }
    if (!key && i<7 && job.test(value) && !['education','experience','skills'].includes(section)) {
      title ||= value;
      continue;
    }
    if (!key && i<12 && /^(?:Hà Nội|Hải Phòng|Đà Nẵng|Nghệ An|Hà Tĩnh|Thanh Hóa|Hồ Chí Minh|Bắc Ninh|Thái Nguyên|Bắc Giang|Vinh|Hà Nam|Bình Dương|Đồng Nai|Hanoi|Ho Chi Minh City|河内|义安|北宁)(?:[,，]\s*(?:Việt Nam|Vietnam|越南))?$/iu.test(line)) {
      location ||= line;
      continue;
    }
    if (section==='experience') jobs.push(value);
    const years=value.match(duration)?.[0];
    if (years && (section==='experience'||/kinh nghiệm|experience|工作经验/iu.test(years))) {
      experience ||= key==='experience' && value.length<80 ? value : years;
    }
    if (key!=='education' && languages.scan(value,section==='languages')) continue;
    if (dateOnly.test(value)) {afterSchool=nextToSchool;continue;}
    const academic=key==='education'||school.test(value)||degree.test(value);
    if (academic && section!=='experience' && value.length<=220) {
      afterSchool=true;
      const major=value.match(/(?:chuyên ngành|ngành học|major(?: in)?|专业|전공)\s*[:：-]?\s*(.+)$/iu);
      const parts=(major ? value.slice(0,major.index) : value)
        .replace(/^(cử nhân|thạc sĩ|tiến sĩ)\s+(?!(?:ngành|đại học|tại|trường)\s)(?=\p{L})/iu,'$1 - ')
        .replace(/^(.+?)\s+(学士|本科|硕士|博士)$/u,(all,prefix,level)=>school.test(prefix) ? all : prefix+' - '+level)
        .replace(/((?:大学|学院|大學))\s+(.+?)\s+(本科|硕士|博士|大专)$/u,'$1 - $2 - $3')
        .split(/\s+[-–—]\s+|\s*[,;]\s+|\s+(?:in|ngành)\s+/iu);
      if (major) add(majors,major[1]);
      for (const part of parts) {
        if (degree.test(part)||school.test(part)||key==='education' && parts.length===1) add(schools,part);
        else if (parts.length>1 && !/GPA|điểm|xếp loại|tốt nghiệp|honors/i.test(part)) add(majors,part);
      }
      continue;
    }
    if (number || years) continue;
    if ((section==='education' || nextToSchool) && !key && schools.length && value.length<85 && !/GPA|điểm|xếp loại|tốt nghiệp|honors|^(\d|[^\s:]+:)/iu.test(value)) {
      add(majors,value);
    } else if (['skills','certificates'].includes(section) && !/^[^:：]{1,24}[:：]$/.test(value)) add(skills,value);
    else if (!key && /^(?:AutoCAD|SolidWorks|CNC|Microsoft Office|Excel|SAP|Python|SQL|ISO ?\d{4,5}|Power BI)\b/iu.test(value)) add(skills,value);
  }
  const {name,original}=candidateName(names);
  const calculated=!experience && workMonths(jobs);
  const values=[name,phoneNumber,location||hometown,role||title,schools.join('; '),majors.join('; '),
    experience||calculated||'',skills.join('\n'),languages.format()];
  return {values,original,calculated:Boolean(calculated)};
}

export const parseCV=text=>extractCV(text).values;

async function pdfText(data) {
  const pdf = await import('../assets/vendor/pdf.js');
  pdf.GlobalWorkerOptions.workerSrc = new URL('../assets/vendor/pdf.worker.js', import.meta.url).href;
  const task = pdf.getDocument({data, isEvalSupported:false, useSystemFonts:true,
    cMapUrl:new URL('../assets/vendor/cmaps/', import.meta.url).href,cMapPacked:true});
  try {
    const doc = await task.promise;
    if (doc.numPages>40) throw new Error('PDF_LIMIT');
    const lines = [];
    for (let i=1;i<=doc.numPages;i++) {
      const page = await doc.getPage(i);
      const {items} = await page.getTextContent();
      let line='', y, end;
      for (const item of items) {
        if (!item.str?.trim()) {
          if (line && item.str) line+=' ';
          continue;
        }
        const [, , , , x, top] = item.transform;
        if (line && (Math.abs(top-y)>3 || x-end>32 || x<end-10)) {
          lines.push(line);
          line='';
        }
        line += (line && x-end>1 ? ' ' : '') + item.str;
        end=x+item.width;
        y=top;
      }
      lines.push(line);
      page.cleanup();
    }
    return lines.join('\n');
  } finally { await task.destroy(); }
}

async function wordText(data) {
  const {unzipSync} = await import('../assets/vendor/fflate.js');
  const path = 'word/document.xml';
  let remaining=8*1024*1024;
  const files = unzipSync(data,{filter:file=>{
    if (file.name!==path && !/^word\/header\d+\.xml$/.test(file.name)) return false;
    remaining-=file.originalSize;
    if (remaining<0) throw new Error('DOCX_LIMIT');
    return true;
  }});
  if (!files[path]) throw new Error('DOCX_LIMIT');
  const paragraphs=[];
  for (const part of [...Object.keys(files).filter(name=>name!==path),path]) {
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(files[part]),'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('DOCX_INVALID');
    for (const p of xml.getElementsByTagNameNS('*','p')) {
      const runs=[...p.getElementsByTagNameNS('*','*')];
      if (runs.some(node=>node.localName==='p')) continue;
      paragraphs.push(runs.map(node=>node.localName==='t' ? node.textContent : node.localName==='tab' ? '\t' : node.localName==='br' ? '\n' : '').join(''));
    }
  }
  return paragraphs.join('\n');
}

export async function readCV(file) {
  if (!file.size || file.size>10*1024*1024) throw new Error('SIZE');
  const ext=file.name.split('.').pop().toLowerCase();
  if (ext==='txt') return file.text();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext==='pdf') return pdfText(bytes);
  if (ext==='docx') return wordText(bytes);
  throw new Error('FORMAT');
}
