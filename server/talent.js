import { HttpError } from './auth.js';
import { choices,columns } from '../js/talent-stats.js';

// Initial records are served only through the authenticated board endpoint.
export const talentBoard = {
  collection:'idlTalent',
  initial:[
    ['Phạm Văn Nam','856183027','义安','QE','大专','电气','6年 PE,QE','','中文正常面试'],
    ['Nguyễn Hồng Ngọc','943156523','义安','阳极','本科','化学','2年阳极','','中文正常面试'],
    ['Nguyễn Trần An Thanh','088 635 4920','义安荣市','PM','本科','国际贸易','1.5采购','有进出口业务证书',''],
    ['Võ Văn Tình','336963386','','CNC','本科','','8年','CNC编程','HSK4'],
    ['Nguyễn Thị Hào','0382.253.020','','Kế Toán','本科','','','','HSK4'],
    ['Lê Anh Hoàng','776920051','','CNC','高中','','','做过Fanuc, Mitsu','Không'],
    ['Hoàng Anh','776920051','','CNC, Khuôn','','','','CNC Khuôn, biết lập trình',''],
  ],
  validate(rows) {
    if (!Array.isArray(rows) || rows.length > 2000 || rows.some(row =>
      !Array.isArray(row) || ![9,columns.length].includes(row.length) ||
      !row.slice(0,9).some(value=>typeof value==='string' && value.trim()) ||
      row.some((value,i)=>typeof value!=='string' || value.length > (i===7 ? 3000 : i===8 ? 1500 : 300) ||
        (choices[i] && value && !choices[i].includes(value))))) {
      throw new HttpError(400,'INVALID_TALENT');
    }
    return rows;
  },
};
