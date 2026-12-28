// Common Vietnamese names as written in Chinese. Only suggest a reading
// when every character is known. A reading is not proof of legal spelling.
const readings = new Map();
for (const pair of (
  '阮:Nguyễn 陈陳:Trần 黎:Lê 范範:Phạm 黄黃:Hoàng 胡:Hồ 武:Vũ 邓鄧:Đặng 杜:Đỗ 裴:Bùi 吴吳:Ngô 杨楊:Dương 李:Lý '+
  '丁:Đinh 潘:Phan 段:Đoàn 梅:Mai 张張:Trương 陶:Đào 高:Cao 林:Lâm 谢謝:Tạ 何:Hà 苏蘇:Tô 郑鄭:Trịnh 冯馮:Phùng '+
  '王:Vương 刘劉:Lưu 赵趙:Triệu 周:Chu 徐:Từ 孙孫:Tôn 马馬:Mã 郭:Quách 朱:Chu 萧蕭:Tiêu 罗羅:La 梁:Lương 许許:Hứa '+
  '文:Văn 氏:Thị 德徳:Đức 明:Minh 玉:Ngọc 安:An 英:Anh 南:Nam 红紅:Hồng 洪:Hồng 花:Hoa 华華:Hoa 兰蘭:Lan '+
  '芳方:Phương 秋:Thu 香:Hương 清青:Thanh 海:Hải 龙龍:Long 山:Sơn 俊峻:Tuấn '+
  '雄:Hùng 强強:Cường 勇:Dũng 光:Quang 中忠:Trung 国國:Quốc 成城:Thành 功公:Công '+
  '平:Bình 福:Phúc 辉輝:Huy 慧:Tuệ 美:Mỹ 丽麗:Lệ 莲蓮:Liên 雪:Tuyết 月:Nguyệt 云雲:Vân 阳陽:Dương '+
  '玲:Linh 灵靈:Linh 霞:Hà 河:Hà 江:Giang 庄莊:Trang 妆妝:Trang 琼瓊:Quỳnh 燕:Yến 诗詩:Thơ 书書:Thư '+
  '草:Thảo 桃:Đào 贤賢:Hiền 玄:Huyền 水:Thủy 翠:Thúy 春:Xuân 夏:Hạ 冬:Đông 东東:Đông 金:Kim 银銀:Ngân '+
  '珍:Trân 心:Tâm 新:Tân 进進:Tiến 胜勝:Thắng 达達:Đạt 维維:Duy 伟偉:Vĩ 杰傑:Kiệt 宏:Hoành 智:Trí '+
  '仁:Nhân 天:Thiên 生:Sinh 大:Đại 家:Gia 宝寶:Bảo 富:Phú 泰:Thái 太:Thái 康:Khang 庆慶:Khánh 正:Chính '+
  '道:Đạo 有:Hữu 如:Như 秀:Tú 和:Hòa 义義:Nghĩa 敏:Mẫn 静靜:Tĩnh 雅:Nhã 艳艷:Diễm 凤鳳:Phượng 娥:Nga '+
  '越:Việt 风風:Phong 峰:Phong 宁寧:Ninh 永:Vĩnh 友:Hữu 信:Tín 学學:Học 科:Khoa 才:Tài 荣榮:Vinh '+
  '阿:A 顺順:Thuận 贞貞:Trinh 良:Lương 雯:Văn 媛:Viện 婷:Đình 菊:Cúc 莹瑩:Oánh 莉:Lợi 娟:Quyên '+
  '欣:Hân 锦錦:Cẩm 先仙:Tiên 宗:Tông 坚堅:Kiên 栋棟:Đống 毅:Nghị 飞飛:Phi'
).split(' ')) {
  const [chars,reading]=pair.split(':');
  for (const char of chars) readings.set(char,reading);
}

const surname=/^(?:Nguyen|Tran|Le|Pham|Vo|Vu|Hoang|Huynh|Dang|Bui|Do|Ho|Ngo|Duong|Ly|Dinh|Phan|Doan|Mai|Truong|Dao|Cao|Lam|Ta|Ha|To|Trinh|Phung|Luong|Luu|Thai|Chau|Vuong|Tong|Quach|Mac|Bach|Kieu|Dau|La|Trieu|Diem|Ninh|Hua|Phan|Nong|Dam|Thach) /i;
const fold = s=>s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d');
const latin = /^[\p{Script=Latin}'-]+(?: [\p{Script=Latin}'-]+){1,6}$/u;
const han = /^[\p{Script=Han}]{2,5}$/u;

export function candidateName(entries) {
  const choices=[];
  for (const {value,explicit,vietnamese,header} of entries) {
    for (const part of value.split(/[()（）/／,，;；]|\s+[-–]\s+|(?<=\p{Script=Han})\s+(?=\p{Script=Latin})|(?<=\p{Script=Latin})\s+(?=\p{Script=Han})/u)) {
      const name=part.trim().replace(/^(?:Mr|Ms|Mrs)\.?\s+/i,'');
      if (!name) continue;
      const vn = latin.test(name) && surname.test(fold(name))
        && !/^(?:Ha Noi|Ha Nam|Ha Tinh|Ho Chi Minh|Cao Bang|Lam Dong|Phu Tho|Thai Nguyen|Ninh Binh|Lam Viec|Ho Ten)$/i.test(fold(name));
      if (vn && (explicit || header || /\p{Lu}/u.test(name[0]))) {
        choices.push({name,score:(vietnamese?100:explicit?80:60)+(fold(name)!==name?10:0)});
      } else if (explicit && latin.test(name)) {
        choices.push({name,score:vietnamese?90:45});
      } else if (han.test(name) && (explicit || (header && /^[阮陈陳黎范黄黃胡武邓鄧杜裴吴吳杨楊李丁潘张張王刘劉赵趙周郑鄭]/u.test(name)))) {
        const parts=[...name].map(c=>readings.get(c));
        choices.push(parts.every(Boolean) ? {name:parts.join(' '),original:name,score:explicit?50:30} : {name,score:20});
      } else if (explicit && /^[\p{L}.' -]{2,80}$/u.test(name)) choices.push({name,score:25});
    }
  }
  const best=choices.sort((a,b)=>b.score-a.score)[0] || {name:''};
  if (best.name && fold(best.name)===best.name && best.score<90) {
    const reading=choices.find(c=>c.original && fold(c.name).toLowerCase()===fold(best.name).toLowerCase());
    if (reading) return reading;
  }
  return best;
}
