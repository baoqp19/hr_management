// Column order matches the IDL talent table. Never derive a value from the filename.
const labels = [
  'họ tên ứng viên|họ (?:và )?tên|full name|name|姓名',
  'số điện thoại|điện thoại|sđt|di động|mobile|phone(?: number)?|tel|联系电话|手机(?:号码)?|电话',
  'địa chỉ(?: hiện tại)?|nơi ở(?: hiện tại)?|khu vực|location|address|所在地区|现居地|地址',
  'vị trí (?:ứng tuyển|mong muốn)|chức danh ứng tuyển|ứng tuyển|position(?: applied for)?|job title|应聘岗位|应聘职位|求职意向',
  'trình độ học vấn|học vấn|bằng cấp|education|degree|学历',
  'chuyên ngành|ngành học|major|field of study|专业',
  'số năm kinh nghiệm|kinh nghiệm(?: làm việc)?|years of experience|(?:work )?experience|工作年限|工作经验',
  'kỹ năng(?: chuyên môn| chính / chuyên môn| chính)?|chuyên môn|(?:core |technical )?skills|核心技能/专业特长|核心技能|专业特长|技能',
  '(?:trình độ )?tiếng (?:trung(?: quốc)?|hoa)|chinese(?: level| proficiency)?|中文水平|汉语水平|中文',
];
const fields = labels.map(label=>new RegExp('^(?:'+label+')(?:\\s*[:：–-]\\s*|\\s+|$)(.*)$','iu'));
const boundary = /^(?:email|e-mail|ngày sinh|giới tính|mục tiêu|sở thích|chứng chỉ|liên hệ|thông tin|ngoại ngữ|hoạt động|languages?|summary|contact|certificates?|邮箱|性别|出生|个人信息|证书)|^[^:：]{1,35}[:：]/iu;
const phone = /(?<!\d)(?:\+?84[ .-]?|0)?[35789](?:[ .-]?\d){8}(?!\d)|(?<!\d)(?:\+86[ -]?)?1[3-9]\d{9}(?!\d)/;
const years = /\d+(?:[.,]\d+)?\+?\s*(?:năm kinh nghiệm|years? (?:of )?experience|年工作经验)/iu;

export function parseCV(text) {
  const rows = text.normalize('NFC').split(/[\r\n|\t]+/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean);
  const result = Array(9).fill('');
  let active = -1;
  for (const line of rows) {
    const index = fields.findIndex(pattern=>pattern.test(line));
    if (index>=0) {
      active = index;
      const value = line.match(fields[index])[1].trim();
      if (!value) continue;
      if (!result[index]) result[index] = value;
      active = -1;
    } else if (active>=0) {
      if (!boundary.test(line) && !result[active] && (active!==6 || /\d+\s*(?:năm|years?|年)/iu.test(line))) result[active] = line;
      active = -1;
    }
  }
  const header = rows.slice(0,3).find((line,index)=>/^\p{Lu}\p{L}+(?: \p{Lu}\p{L}+){1,4}$/u.test(line)
    && !fields.some(pattern=>pattern.test(rows[index-1] || ''))
    && !/^(?:Hà Nội|Hà Nam|Hà Tĩnh|Hồ Chí Minh|Cao Bằng|Lâm Đồng|Phú Thọ)$/iu.test(line)
    && /^(?:Nguyễn|Trần|Lê|Phạm|Võ|Vũ|Hoàng|Huỳnh|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Đinh|Phan|Đoàn|Mai|Trương|Đào|Cao|Lâm|Tạ|Hà|Tô) /iu.test(line));
  result[0] ||= header || '';
  const digits = result[1].replace(/\D/g,'');
  if (!/^\+?[\d ().-]+$/.test(result[1]) || digits.length<9 || digits.length>15)
    result[1] = rows.filter(line=>!/@|(?:^|\s)(?:ID|CCCD|CMND|身份证)[:： ]/i.test(line)).join('\n').match(phone)?.[0] || '';
  result[4] ||= text.match(/(?:thạc sĩ|cử nhân|cao đẳng|trung cấp|THPT|本科|大专|硕士|博士|高中)/iu)?.[0] || '';
  result[6] ||= text.match(years)?.[0] || '';
  result[8] ||= text.match(/HSK\s*(?:level|cấp|bậc)?\s*[1-9](?:级)?/iu)?.[0] || '';
  return result;
}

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
        if (!item.str?.trim()) continue;
        const [, , , , x, top] = item.transform;
        if (line && (Math.abs(top-y)>3 || x-end>50 || x<end-10)) {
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
  const files = unzipSync(data,{filter:file=>file.name===path && file.originalSize<=8*1024*1024});
  if (!files[path]) throw new Error('DOCX_LIMIT');
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(files[path]),'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('DOCX_INVALID');
  return [...xml.getElementsByTagNameNS('*','p')].map(p=>
    [...p.getElementsByTagNameNS('*','*')].map(node=>({t:node.textContent,tab:'\t',br:'\n'})[node.localName] || '').join('')
  ).join('\n');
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
