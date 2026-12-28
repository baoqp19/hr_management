import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCV,readCV,extractCV} from '../js/cv.js';
import {talentBoard} from '../server/talent.js';
import {workHandler} from '../server/work-items.js';

test('an IDL CV can fill all nine fields from multiple sections and inline labels',()=>{
  const {values,calculated}=extractCV([
    '姓名：阮氏玉兰','越文名：Nguyễn Thị Ngọc Lan','SĐT: 0912 000 000 Địa chỉ: Nghệ An',
    'Vị trí ứng tuyển: QE','HỌC VẤN','2015 - 2019','Đại học Vinh','Cử nhân ngành Công nghệ thông tin',
    'KINH NGHIỆM LÀM VIỆC','01/2020 - 12/2021','03/2021 - 12/2022',
    'KỸ NĂNG','• Excel','• Power BI','• Excel','Ngoại ngữ: Anh, Trung, Hàn',
    'Chứng chỉ: IELTS 7.0, HSK 5 (250/300), HSKK trung cấp, TOPIK II cấp 4',
  ].join('\n'));
  assert.equal(calculated,true);
  assert.deepEqual(values,['Nguyễn Thị Ngọc Lan','0912 000 000','Nghệ An','QE','Đại học Vinh; Cử nhân',
    'Công nghệ thông tin','3 năm','Excel\nPower BI',
    'Tiếng Anh: IELTS 7.0\nTiếng Trung: HSK 5 (250/300), HSKK trung cấp\nTiếng Hàn: TOPIK II cấp 4']);
});

test('name readings are reviewable and do not override an explicit Vietnamese spelling',()=>{
  const {values,original}=extractCV('姓名：阮文安\n英语：流利，中文HSK5，韩语TOPIK 4');
  assert.equal(original,'阮文安');
  assert.equal(values[0],'Nguyễn Văn An');
  assert.equal(values[8],'Tiếng Anh: 流利\nTiếng Trung: HSK5\nTiếng Hàn: TOPIK 4');
  assert.equal(parseCV('姓名：武氏兰（Võ Thị Lan）')[0],'Võ Thị Lan');
  assert.equal(parseCV('姓名：阮龘')[0],'阮龘');
  assert.equal(parseCV('NGUYEN VAN AN (阮文安)')[0],'Nguyễn Văn An');
});

test('education, major and proficiency remain separate in multilingual CVs',()=>{
  const row=parseCV('Education\nBachelor of Science in Electrical Engineering\nLanguages\nEnglish (TOEIC 850)\nChinese: intermediate\nKorean\nBasic');
  assert.equal(row[4],'Bachelor of Science');
  assert.equal(row[5],'Electrical Engineering');
  assert.equal(row[8],'Tiếng Anh: TOEIC 850\nTiếng Trung: intermediate\nTiếng Hàn: Basic');
  const chinese=parseCV('教育背景\n河内大学 国际贸易 本科\n工作经验：6年\n外语水平：英语流利，韩语中级');
  assert.deepEqual(chinese.slice(4,7),['河内大学; 本科','国际贸易','6年']);
  assert.equal(chinese[8],'Tiếng Anh: 流利\nTiếng Hàn: 中级');
  const korean=parseCV('학력: 학사\n전공: 경영학\n어학능력\n영어: TOEIC 900\n중국어: HSK 5\n한국어: 고급');
  assert.equal(korean[8],'Tiếng Anh: TOEIC 900\nTiếng Trung: HSK 5\nTiếng Hàn: 고급');
  assert.equal(parseCV('Tiếng Hàn: Trung cấp')[4],'');
  assert.equal(parseCV('Chuyên ngành: Ngôn ngữ Anh')[8],'');
  assert.deepEqual(parseCV('Học vấn: Cử nhân Kế toán').slice(4,6),['Cử nhân','Kế toán']);
  assert.equal(parseCV('工作经历\n2020年01月 - 2021年12月')[6],'2 năm');
  assert.equal(parseCV('Mục tiêu: IELTS 8.0')[8],'');
});

test('CV preserves Vietnamese characters, phone formatting and the nine column order',async()=>{
  const text='Họ và tên: Nguyễn An\nSĐT: 0382.000.000\nĐịa chỉ: Vinh\nVị trí ứng tuyển: QE\nHọc vấn: Đại học\nChuyên ngành: Điện\nKinh nghiệm: 3 năm\nKỹ năng: ISO, Excel\nTiếng Trung: HSK4';
  assert.deepEqual(parseCV(await readCV(new File([text],'example.txt'))),
    ['Nguyễn An','0382.000.000','Vinh','QE','Đại học','Điện','3 năm','ISO, Excel','HSK4']);
});
test('partial CV leaves missing fields blank without inferring qualifications',()=>{
  assert.deepEqual(parseCV('姓名：测试\n应聘岗位：CNC\n核心技能/专业特长：编程'),['测试','','','CNC','','','','编程','']);
  assert.deepEqual(parseCV('Work Experience\n2021 - 2024\nEducation:\nSkills: Excel'),['','','','','','','','Excel','']);
  assert.deepEqual(parseCV('NGUYỄN VĂN AN\n+84 912 000 000\nHSK 5'),['NGUYỄN VĂN AN','+84 912 000 000','','','','','','','HSK 5']);
  assert.deepEqual(parseCV(''),Array(9).fill(''));
  assert.deepEqual(parseCV('Địa chỉ:\nHà Nội\nHọc vấn:\nĐiện thoại:\nKỹ năng: Excel'),['','','Hà Nội','','','','','Excel','']);
});
test('talent records require nine string cells and allow the same phone on distinct records',()=>{
  assert.equal(talentBoard.validate(talentBoard.initial).length,7);
  assert.throws(()=>talentBoard.validate([Array(9).fill('')]));
  assert.throws(()=>talentBoard.validate([['x']]));
  assert.deepEqual(talentBoard.validate([]),[]);
});
test('talent board uses its own collection and rejects conflicting edits',async()=>{
  const rows=[parseCV('Name: Test User')];
  let saved;
  const handler=workHandler({boardConfig:talentBoard,env:{DATA_MODE:'live'},authorize:async()=>{},
    connect:async(_,config)=>{
      assert.equal(config.collection,'idlTalent');
      return {read:async()=>({rows:[],revision:'1',etag:'a'}),save:async value=>{saved=value;}};
    }});
  const res={setHeader(){},status(code){this.code=code;return this;},json(){}};
  const req={method:'PUT',headers:{'x-vnhr-request':'1'},body:{rows,revision:'0'}};
  await handler(req,res);
  assert.equal(res.code,409);
  assert.equal(saved,undefined);
  req.body.revision='1';
  await handler(req,res);
  assert.equal(res.code,200);
  assert.deepEqual(saved,rows);
});
