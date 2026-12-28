import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCV,readCV} from '../js/cv.js';
import {talentBoard} from '../server/talent.js';
import {workHandler} from '../server/work-items.js';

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
