# VN-HR工作台

WebApp quản lý công việc phòng nhân sự, hỗ trợ tiếng Trung giản thể và tiếng Việt. HTML5, CSS3, Bootstrap 5, Bootstrap Icons, JavaScript ES modules và Chart.js; API dùng Vercel Functions, nhiệm vụ dùng Firebase Realtime Database và tuyển dụng đọc Google Sheets.

## Chạy thử trên máy

Yêu cầu Node.js 22 trở lên.

```sh
npm install
npm run dev
```

Mở **http://127.0.0.1:4173**. Trên Windows PowerShell nếu `npm.ps1` bị chặn, dùng `npm.cmd install` và `npm.cmd run dev`.

Có thể mở `index.html` bằng VS Code Live Server sau `npm install` (cần HTTP, không mở bằng `file://`). Các thư viện được sao chép vào `assets/vendor/` khi cài đặt, nên giao diện mẫu không cần CDN. Khi `/api/config` trả 404 trên localhost, frontend bật chế độ mẫu và ghi nhãn rõ. Lỗi mạng hay cấu hình API trên môi trường triển khai không tự chuyển sang số liệu mẫu.

## Phạm vi đã triển khai

- Điều hướng không tải lại trang: tổng quan, DL/IDL, đào tạo, quan hệ nhân viên, nhiệm vụ, module, phân tích.
- CRUD nhiệm vụ bằng Bootstrap Modal; hoàn thành, tiến độ 0–100%, tìm theo tên/người phụ trách, lọc chức năng/trạng thái/ưu tiên, CSV UTF-8 BOM tương thích Excel và chống công thức chèn trong ô.
- Nhiệm vụ live lưu trên Firebase Realtime Database và đồng bộ bằng sự kiện đẩy giữa các máy. Các thao tác dùng kiểm tra phiên bản để tránh ghi đè khi nhiều người cùng sửa. Chế độ demo vẫn lưu tại `vnhr.demo.tasks.v1` trong LocalStorage; bản live không tự quay lại dữ liệu mẫu khi lỗi mạng. Có chức năng xuất/nhập nhiệm vụ cũ, giữ nguyên bản gốc trong trình duyệt. Cài đặt menu dùng khóa `vnhr.ui.*`; không lưu token, nhiệm vụ live hoặc dữ liệu tuyển dụng vào LocalStorage.
- Dashboard và phân tích tính từ cùng một kho nhiệm vụ. Đào tạo và quan hệ nhân viên có thêm mới, sửa từng dòng, tải lại dữ liệu và cập nhật số tổng trên dashboard.
- Dashboard tổng quan DL/IDL dùng chính dữ liệu đồng bộ của từng module. Các trang DL/IDL có KPI, biểu đồ, bảng và lọc ngày/nhóm.
- DL có tổng quan BU1, BU3 và tổng, biên chế/tại chức, tỷ lệ đủ biên chế và vào làm/nghỉ việc theo tuần thứ Bảy–thứ Sáu. IDL có so sánh biên chế/tại chức, nhu cầu/đã tuyển, tỷ lệ đạt và tiến độ.
- Đồng bộ mặc định 60 giây, nút làm mới, chống yêu cầu trùng trong mỗi module; thất bại tăng thời gian chờ đến tối đa 5 phút. Dữ liệu thành công gần nhất được giữ trong bộ nhớ phiên; lỗi lần đầu hiển thị trạng thái chưa có dữ liệu. Đăng xuất xóa dữ liệu tuyển dụng trong bộ nhớ và bỏ kết quả của yêu cầu còn đang chạy.

Không có ảnh tham chiếu trong tệp yêu cầu nhận được; giao diện hiện tại dựa trên mô tả sidebar navy, header trắng và nền nội dung xanh nhạt.

## IDL离职情况

Phần **IDL离职情况** nhập hai file xuất IDL từ hệ thống, gồm danh sách 在职 và danh sách 离职. Chọn **Nhập dữ liệu tuần**, tải hai file `.xlsx`, `.xls` hoặc `.csv` (mỗi file tối đa 10 MB), kiểm tra ngày chốt rồi **Xem trước → Lưu bản ghi**. Kỳ gồm ngày chốt và 6 ngày trước đó theo giờ Việt Nam. Ngày mặc định là hôm nay, hoặc ngày đầy đủ trong tên file như `EXPORT20261212lizhi.XLSX`. Có thể đổi ngày để nhập lại một kỳ lịch sử.

Nhân sự được chia theo cột **所属处级单位** thành hai nhóm. Giá trị `运营管理处 VN`, kể cả dạng có mã phía trước như `329971/运营管理处 VN`, thuộc **运营管理处 VN**. Tất cả đơn vị khác gộp vào **周边**. Cách chia này áp dụng cho cả tại chức và nghỉ việc. Công cụ tự nhận `立讯工号`, `姓名`, `部门`, `直属主管`, `职级`, `离职日期`, `离职原因1` và hỗ trợ đổi sheet, dòng tiêu đề, cột tương ứng và nhóm trước khi xem trước. Cả hai file cần cột mã nhân viên, đơn vị và cấp bậc. Hệ thống bỏ qua các dòng không có cấp bậc. File nghỉ việc cần thêm cột họ tên và ngày nghỉ. Nếu ngày nghỉ trống, hệ thống chia đều khoảng giữa hai ngày đã biết gần nhất theo thứ tự dòng có cấp bậc trong file, làm tròn đến ngày gần nhất rồi lọc theo tuần. Nếu thiếu mốc trước hoặc sau, cần bổ sung ngày cho dòng được báo. Bản xem trước cho biết số dòng bị bỏ qua và số ngày nghỉ ước tính trong tuần. Bảng chi tiết đánh dấu từng ngày ước tính. Những thông tin chi tiết còn thiếu hiển thị “—”. Giao diện và 工作总览 chỉ hiển thị các bản chốt theo hai nhóm mới. Nguồn nghỉ việc Google Sheets cũ đã được gỡ khỏi mã nguồn.

Thanh công cụ chỉ hiển thị icon. Nhấn icon điều chỉnh để chọn tuần hoặc tháng, icon lịch để chọn kỳ, icon mũi tên vòng để làm mới, icon tải lên để nhập hai file Excel, hoặc icon tệp để nhập bản chốt đã tính. Mỗi icon có tên truy cập và chú thích khi rê chuột. Nhấn Escape để đóng bộ chọn đang mở.

**在职** đếm mã nhân viên duy nhất trong file đang làm tại ngày chốt. **离职** đếm người có ngày nghỉ trong khoảng 7 ngày, gồm cả ngày đầu và ngày cuối. Dòng trùng hoàn toàn được loại trùng và báo số dòng trong xem trước. Bản ghi cùng mã nhưng mâu thuẫn hoặc ngày không hợp lệ bị chặn để kiểm tra. Ngày hỗ trợ serial Excel (cả hệ ngày 1900 và 1904), ISO, DMY và định dạng ngày Trung Quốc. Mã nhân viên giữ định dạng số 0 đầu nếu có. Chỉ dùng file đúng thời điểm chốt.

Công thức được giữ là **离职率 = 离职 ÷ (在职 + 离职) × 100%**. Mẫu số bằng 0 hiển thị “—”. Biểu đồ có hai cột số người và đường phần trăm trên trục riêng, kèm bảng số theo hai đơn vị và tổng. Bấm cột nghỉ việc, điểm tỷ lệ, số người nghỉ hoặc tỷ lệ trong bảng/tổng để xem mã nhân viên, họ tên, đơn vị thống kê, bộ phận, chủ quản, cấp bậc, lý do và ngày nghỉ. Bộ lọc BU của phần tuyển dụng không tác động đến phần nghỉ việc. 工作总览 tiếp tục hiển thị số tại chức, số nghỉ và tỷ lệ của kỳ tuần đã nhập mới nhất cùng đúng khoảng ngày.

Chọn **Theo tuần** để xem từng kỳ đã lưu, hoặc **Theo tháng** để tổng hợp theo tháng dương lịch. Số nghỉ tháng lấy theo ngày nghỉ thực tế. Với ngày xuất hiện trong nhiều kỳ, hệ thống dùng kỳ có ngày chốt mới nhất và lấy phiên bản cập nhật mới nhất khi ngày chốt trùng nhau. Số tại chức tháng dùng lần chốt gần nhất trong tháng. Nếu chưa có lần chốt trong tháng thì tỷ lệ hiển thị “—”. Giao diện luôn báo số ngày có dữ liệu trên tổng số ngày trong tháng và chỉ ghi đủ dữ liệu khi đã phủ toàn bộ tháng. Chỉ các tuần theo hai nhóm mới được đưa vào bộ chọn kỳ và tổng hợp tháng.

Có thể chuẩn bị bản chốt JSON từ hai file trên máy bằng `npm run prepare:idl-turnover -- --active active.xlsx --leavers leavers.xlsx --date 2026-12-12`. Kết quả mặc định nằm trong `.local/idl-turnover/`, được loại khỏi Git và bản build web. Chọn **Nhập bản chốt đã tính** để xem trước và lưu bằng cơ chế hiện có. Công cụ chuẩn bị không tự ghi vào máy chủ. Tên file nguồn và các trường cần cho báo cáo được giữ trong bản chốt, danh sách tại chức chỉ giữ số lượng.

API `/api/idl-turnover` dùng phiên đăng nhập và cấu hình Firebase hiện có, lưu mỗi tuần riêng tại `/vnhr/idlTurnoverWeeks/week-YYYY-MM-DD`. Lịch sử trả số tổng hợp. Khi mở chi tiết hoặc tổng hợp tháng, ứng dụng đọc các bản ghi tuần cần thiết qua API đã đăng nhập. Danh sách đang làm chỉ lưu số lượng theo đơn vị cùng người nghỉ thuộc tuần được nhập. File đọc trong trình duyệt; chỉ gửi các trường đã chọn, không tải toàn bộ file lên server. Thay thế tuần đã nhập cần chọn xác nhận trong xem trước và đúng phiên bản/ETag; dữ liệu các tuần khác được giữ nguyên. Lưu lỗi giữ bản nháp, tải lại lỗi giữ số gần nhất và báo lỗi. Đăng xuất xóa lịch sử, chi tiết và bản nháp khỏi bộ nhớ; yêu cầu đến muộn bị bỏ. Bản live không lưu dữ liệu cá nhân vào LocalStorage; bản demo có kho riêng `vnhr.demo.idl-turnover.v1`. Mục này có nút làm mới riêng và được làm mới khi đăng nhập, mở lại trang hoặc làm mới tổng quan. Phần tuyển dụng IDL vẫn đọc Google Sheets; nguồn nghỉ việc Google Sheets cũ không còn được gọi. Bộ đọc Excel dùng [SheetJS CE 0.20.3](https://docs.sheetjs.com/docs/getting-started/installation/standalone/), đóng gói cục bộ cùng website.

## 中干签证管理

Mở **中干签证管理 / Quản lý visa cán bộ** để xem mặc định những visa hết hạn từ hôm nay đến 10 ngày tới, gồm hôm nay và ngày thứ 10, theo giờ Việt Nam. Danh sách sắp ngày hết hạn gần nhất lên đầu. Có bộ lọc toàn bộ, đã hết hạn, còn hạn, thiếu ngày hết hạn; tìm theo tên, mã nhân viên, hộ chiếu hoặc bộ phận và phân trang 50 dòng.

Bên dưới danh sách có tùy chọn **Hiện/Ẩn dữ liệu Excel**, mặc định thu gọn và ghi nhớ lựa chọn trong trình duyệt. Khi mở, bảng hiển thị toàn bộ hồ sơ đã lưu với đầy đủ các cột từ Excel, gồm các chỉnh sửa đã lưu; có phân trang riêng và nút sửa từng dòng. Bộ lọc visa sắp hết hạn phía trên không giới hạn bảng này.

Dữ liệu khởi tạo gồm 761 dòng từ file `立铠-义安外干明细表及签证登记.xlsx`, nằm tại `server/visa-seed.js`, không đưa vào bản frontend công khai. Sáu dòng thiếu tên vẫn giữ nguyên; tám ô ngày không hợp lệ được để trống và giữ giá trị gốc trong ghi chú, không tự đoán ngày. Hai dòng thiếu ngày hết hạn được tách vào bộ lọc tương ứng.

Chọn **Thêm visa / Sửa** để chỉnh tất cả các cột gốc, ngày hết hạn và ghi chú. Chọn **Nhập Excel** để chọn file `.xlsx`/`.xls` tối đa 10 MB, chọn trang tính, xem trước rồi xác nhận thay toàn bộ danh sách. Việc nhập giữ số 0 đầu mã nhân viên, đọc được hệ ngày Excel 1900/1904, giữ riêng từng dòng nguồn kể cả cùng người; không tự loại các lần đăng ký visa. **Xuất CSV** xuất toàn bộ danh sách đã lưu, có BOM UTF-8 và chống công thức chèn trong ô. Lưu trên website không sửa ngược file Excel gốc.

Bản live sử dụng phiên đăng nhập và cấu hình Firebase hiện có, qua `/api/visas`, lưu tại `/vnhr/chineseStaffVisas/registry`. Khi chưa có bản lưu, API trả dữ liệu khởi tạo; lần lưu đầu tạo bản dữ liệu dùng chung. Bản lưu rỗng được giữ nguyên, không khôi phục dữ liệu gốc. Ghi có kiểm tra revision và ETag để tránh ghi đè chỉnh sửa đồng thời. Lỗi lưu giữ bản nháp; xung đột cần đóng form, tải lại rồi mở sửa. Đăng xuất xóa dữ liệu khỏi bộ nhớ và bỏ các phản hồi đến muộn. Mỗi lần mở lại mục này sẽ tải bản dùng chung và đặt lại bộ lọc 10 ngày. Bản demo bắt đầu trống, lưu riêng trong trình duyệt tại `vnhr.demo.visas.v1`.

Để đọc lại file nguồn thành dữ liệu khởi tạo phía máy chủ trước khi triển khai:

```sh
node scripts/import-visa.mjs "đường-dẫn-file.xlsx"
```

Lệnh này không ghi Firebase và không ghi đè dữ liệu live đã lưu. Chạy `npm run dev:local` để kiểm tra đầy đủ API bằng cấu hình live; `npm run dev` chỉ chạy bản demo. Cần triển khai bản mã mới để mục này xuất hiện trên website đang dùng.

## 2027年培训规划

Trong **培训管理**, mục **2027年培训规划** hiển thị 11 chương trình từ ảnh bằng biểu đồ Gantt 12 tháng. Bấm thanh màu hoặc **Sửa** để chỉnh tên chương trình, đơn vị tổ chức, tháng bắt đầu/kết thúc và ghi chú; có thể thêm hoặc xóa chương trình. Dòng nguồn ghi “9-8月” được biểu diễn từ tháng 8 đến tháng 9 và giữ ghi chú nguyên bản để đối chiếu.

Bản live dùng phiên đăng nhập và Firebase hiện có, lưu qua `/api/training-plan` tại `/vnhr/trainingPlans/2027`. Mở lại trang hoặc bấm **Tải lại** sẽ đọc dữ liệu dùng chung. Lưu có kiểm tra phiên bản để tránh ghi đè chỉnh sửa đồng thời; lỗi giữ bản nháp để thử lại. Danh sách đã xóa hết vẫn được lưu rỗng. Bản demo lưu riêng trong trình duyệt tại `vnhr.demo.training-plan-2027.v1`. Kế hoạch năm được quản lý riêng với các hoạt động đào tạo thực tế.

Khởi tạo dữ liệu ảnh trên Firebase và đọc lại kiểm tra bằng lệnh dưới đây; nếu đã có bản lưu, lệnh giữ nguyên dữ liệu hiện có:

```sh
node --env-file-if-exists=.env scripts/initialize-training-plan.mjs
```

## Bật nhiệm vụ realtime

Trong **Đào tạo / 培训管理**, mục **种子教官** có hai tab giữ nguyên tên sheet: **种子教官专案BU3** (tiến độ và bảng theo bộ phận), **部门明细** (chi tiết, gồm ghi chú lý do nghỉ việc). Dữ liệu ban đầu nhập từ `种子教官专案BU3_数据整理.xlsx`, giữ trong `data/seed-instructors.js` để khởi tạo khi chưa có bản đã lưu.

Chọn **Thêm bộ phận / 新增部门**, **Sửa / 编辑** hoặc **Xóa / 删除** để quản lý bộ phận trong bất kỳ tab nào. Form lưu tên bộ phận, sáu chỉ số số người và ghi chú lý do nghỉ việc; xóa cần xác nhận tên bộ phận trong hộp thoại. Hai tab dùng chung một bộ dữ liệu; khi lưu, cả hai bảng, tổng cộng và các ô tiến độ cập nhật cùng lúc. Có thể xóa hết rồi thêm lại; danh sách trống được lưu lại, không khôi phục số liệu gốc khi mở trang. Tổng cộng tính từ các bộ phận như công thức Excel; nếu bất kỳ bộ phận nào thiếu một chỉ số, tổng chỉ số đó hiển thị “—”, không coi ô trống là 0. Không cộng số sơ cấp với trung cấp để tính số người tham gia.

Bản live lưu toàn bộ bộ dữ liệu cùng phiên bản qua `/api/seed-instructors` vào Firebase `/vnhr/seedInstructors/bu3`, sử dụng cấu hình và phiên đăng nhập hiện có. Mở lại trang hoặc mở trên máy khác sẽ đọc bản đã lưu; **Tải lại** ở mục này hoặc ở đầu trang Đào tạo đọc lại dữ liệu dùng chung. Ghi có điều kiện bằng ETag và phiên bản ngăn ghi đè thay đổi của người khác; khi xung đột, hủy form, tải lại rồi mở sửa lại. Lỗi lưu giữ nguyên bản nháp để thử lại, chỉ thông báo thành công sau khi server xác nhận. Đăng xuất xóa dữ liệu đã tải và bản nháp khỏi bộ nhớ, bỏ kết quả của yêu cầu đến muộn. Bản demo lưu riêng tại LocalStorage `vnhr.demo.seed-instructors.v1`, chỉ trong trình duyệt đó. Việc lưu trên web không ghi ngược vào Excel. Các tab dùng được bằng phím mũi tên, Home và End; đổi ngôn ngữ không làm mất nội dung đang nhập.

Đào tạo (`培训`) và quan hệ nhân viên (`员工关系`) dùng chung cấu hình Firebase và phiên đăng nhập hiện có. Chọn **Thêm đào tạo**, **Thêm việc quan hệ nhân viên** hoặc **Sửa** để cập nhật nội dung, loại, người phụ trách và trạng thái. Đào tạo có số người dự kiến (để trống nếu chưa có số; 0 là số thực tế) và ngày hoàn thành; cột và ô nhập ngày kế hoạch đã được bỏ, nhưng ngày kế hoạch của bản ghi cũ vẫn được giữ nguyên khi sửa. Quan hệ nhân viên vẫn có ngày dự kiến.

Khi hoạt động **Đã hoàn thành**, chọn **Thêm ảnh** ở bảng hoặc **Chọn ảnh hoạt động** trong form. Mỗi hoạt động có tối đa 4 ảnh JPG/PNG/WebP, mỗi ảnh gốc không quá 15 MB. Trình duyệt thu nhỏ cạnh dài xuống tối đa 1280 px, chuyển sang JPEG và nén mỗi ảnh xuống tối đa 200 KB trước khi lưu. Có thể xem ảnh và bỏ ảnh trong form; cần bấm **Lưu bản ghi** để lưu thay đổi. Việc hủy form không xóa ảnh đã lưu; đổi trạng thái cũng không tự xóa ảnh cũ.

Bản live lưu **toàn bộ thông tin và ảnh cùng một bản ghi** qua API `/api/modules` vào `/vnhr/moduleEntries`; dữ liệu không mất khi đóng trang, tải lại hoặc mở từ máy khác. Ảnh được kiểm tra định dạng, kích thước và số lượng trên cả trình duyệt lẫn server, không cần cấu hình thêm dịch vụ lưu ảnh. Bản demo có dữ liệu mẫu và lưu riêng tại LocalStorage `vnhr.demo.modules.v1`, chỉ dùng trong trình duyệt đó. Bản live bắt đầu bằng danh sách trống, không trộn dữ liệu mẫu. Sau khi lưu thành công, danh sách, KPI và dashboard cập nhật; dùng **Tải lại** để nhận thay đổi từ máy khác. Lưu thất bại giữ nội dung và ảnh đang nhập trong form để thử lại. Kiểm tra phiên bản ngăn ghi đè khi nhiều người cùng sửa. Không cần thêm biến môi trường hay mở quyền Firebase cho trình duyệt.

### Hai nhóm công việc quan hệ nhân viên

Phần **咨询与异常处理** đọc báo cáo tuần từ tab **Trang tính1** trong [nguồn tư vấn và khiếu nại](https://docs.google.com/spreadsheets/d/1hIq8gKtcnp_oLs6hhZgYzz9LBK5b0nRfl3lnBBporFE/edit). Có số **投诉**, **咨询**, số loại vấn đề và bốn biểu đồ tròn theo **分类**, **业务类型**, **问题类型**, **处理状态**, mỗi nhóm hiện số lượng và phần trăm. Hai chỉ số trên 工作总览 cũng dùng nguồn này. Bảng chi tiết kết hợp dữ liệu Google Sheets với các dòng thêm và chỉnh sửa lưu trong Firebase. Thay đổi trong ứng dụng được ưu tiên theo mã dòng, không ghi ngược lên Google Sheets. Lọc theo cột **日期**, từ thứ Bảy đến thứ Sáu; không dùng nhãn WK thay ngày. Thứ Bảy mặc định mở tuần vừa kết thúc. Có thể đổi tuần và bấm Làm mới; dữ liệu tự tải lại mỗi 60 giây trong phiên đăng nhập.

Tỷ lệ mỗi phần = số bản ghi của nhóm / tổng bản ghi có ngày hợp lệ trong tuần × 100%. Ô phân loại trống thuộc **未分类**, vẫn nằm trong mẫu số; không đếm thành ngày hiện tại khi ngày thiếu hoặc sai. Tuần đã tải được nhưng không có bản ghi hiển thị 0; chưa tải được hiển thị “—”. Nguồn lỗi giữ số liệu thành công gần nhất và báo lỗi. Ô tư vấn/khiếu nại trên Tổng quan dùng cùng nguồn và tuần báo cáo đang chọn.

Bảng và biểu đồ cùng sử dụng `/api/relations-cases` sau khi đăng nhập. API thống kê riêng cho dữ liệu gốc `/api/relations-summary` yêu cầu phiên đăng nhập hiện có, chỉ đọc Google Sheets và chỉ trả **số tổng hợp theo tuần/nhóm**. Không trả tên, mã nhân viên, nội dung phản ánh hoặc kết quả xử lý. Có mặc định nguồn đã kiểm tra; đổi bằng `RELATIONS_SPREADSHEET_ID`, `RELATIONS_SHEET_NAME`, `RELATIONS_SHEET_RANGE` nếu cần. Đăng xuất xóa dữ liệu tổng hợp trong bộ nhớ và bỏ các phản hồi đến muộn. Bảng nhập tay cũ được ẩn, dữ liệu gốc vẫn được giữ trong Firebase; hoạt động nhân viên và ảnh vẫn dùng Firebase như trước.

Trang **员工关系** hiển thị hai bảng, mỗi bảng có nút thêm và chỉnh sửa riêng:

- **咨询与异常处理**: Vấn đề, Ngày, Loại hình (`咨询` hoặc `异常`), DRI/người phụ trách, Tình trạng hoàn thành. Có thể ghi thêm tiến độ và kết quả xử lý tối đa 2000 ký tự. Trạng thái thể hiện Chờ xử lý, Đang xử lý hoặc Đã hoàn thành.
- **员关活动**: Tên hoạt động, Người phụ trách, Ngày diễn ra, Trạng thái và Ảnh hoạt động. Khi chọn Đã hoàn thành, form cho thêm ảnh theo giới hạn phía trên.

Trường `relationSection` (`cases`/`activities`) phân biệt hai nhóm trong cùng kho lưu trữ. Nội dung xử lý lưu ở `completionNotes`. Các trường, ảnh và phiên bản cùng được lưu trong một lần ghi, tải lại được từ máy khác ở bản live. Bản ghi cũ chưa có nhóm vẫn đọc được: loại chính xác `咨询` hoặc `异常` được hiển thị trong bảng xử lý; các loại cũ còn lại giữ ở bảng hoạt động, bảo toàn tên, loại cũ, người phụ trách, ngày, trạng thái và ảnh. Chọn **Nhóm công việc** trong form để chuyển một bản ghi sang nhóm phù hợp. Chuyển nhóm không tự xóa ảnh hoặc ghi chú đã có.

### Hoạt động đã hoàn thành trong tuần trên tổng quan

Khối **重点工作任务** cũ trên tổng quan được thay bằng **本周活动**. Bảng lấy trực tiếp các bản ghi đã lưu ở đào tạo và nhóm hoạt động quan hệ lao động, gồm **Mảng, Tên hoạt động, Người phụ trách, Ngày hoàn thành, Ảnh**. Không cần nhập thêm một bản ghi trên tổng quan. Chỉ lấy trạng thái **Đã hoàn thành**; các vấn đề tư vấn/xử lý bất thường không nằm trong báo cáo hoạt động.

Trang đầu giữ các ô tổng quan, phần **本周活动** và danh sách công việc trong tuần. Đã bỏ banner “每周工作与人力报告”, hai bảng DL/IDL lặp lại và hàng số đếm tuần bên dưới theo yêu cầu của Bảo. Số liệu tuyển dụng chi tiết vẫn ở các trang DL/IDL. Chu kỳ từ thứ Bảy đến thứ Sáu, theo múi giờ ứng dụng. Vào thứ Bảy mặc định mở tuần vừa kết thúc thứ Sáu; các ngày còn lại mở tuần đang diễn ra. Bộ chọn tuần chung điều khiển số DL trên ô tổng quan, ô tư vấn/bất thường và các danh sách công việc/hoạt động. Không tự lùi sang số liệu tuần khác nếu tuần chọn còn thiếu. Riêng **IDL là lũy kế mới nhất**, ghi rõ trên ô tổng quan và không đổi theo tuần.

**Giữ nguyên cụm Tổng quan chức năng ở đầu trang:** bốn ô DL, IDL, Đào tạo, Quan hệ nhân viên cùng liên kết chi tiết, nút tạo/xuất nhiệm vụ và trạng thái kết nối. Bổ sung ô thứ năm **咨询与异常处理**, hiển thị riêng số tư vấn và bất thường trong tuần đang chọn. Các ô Đào tạo/Quan hệ nhân viên giữ tổng số kế hoạch/bản ghi và số đã hoàn thành như trước, ghi rõ **Tất cả bản ghi**. Phần hoạt động và danh sách công việc theo tuần nằm **bên dưới**, không thay thế các ô tổng quan này. Chưa tải dữ liệu thì số đếm hiển thị “—”.

Tư vấn/bất thường lọc theo ngày ghi nhận; nhiệm vụ theo hạn hoàn thành hoặc ngày hoàn thành thực tế. Số nhiệm vụ hoàn thành chỉ đếm `completedAt` trong tuần, không dùng ngày cập nhật hoặc hạn thay thế. Trạng thái tư vấn/nhiệm vụ là trạng thái đang lưu hiện tại, không phải ảnh chụp lịch sử. Thống kê đào tạo và hoạt động quan hệ lao động chỉ đếm các bản ghi đã hoàn thành đúng tuần, không lấy tổng từ trước đến nay.

Nút **Chế độ chụp báo cáo** ẩn thanh điều hướng, phần đầu/cuối ứng dụng và các bộ lọc, mở rộng báo cáo cùng ảnh đã lưu, không cắt số dòng trong một khung cuộn dọc. Bấm nút thoát hoặc Esc để quay lại; chuyển trang cũng thoát chế độ này. Nội dung nhiều có thể dài hơn một màn hình; không tự bỏ bớt công việc/ảnh để ép vừa màn hình. Nút **Làm mới dữ liệu** tải lại DL, IDL và hoạt động; nhiệm vụ tiếp tục đồng bộ thời gian thực. Trạng thái thiếu dữ liệu/đồng bộ lỗi vẫn hiện trên báo cáo; dữ liệu thiếu là “—”, không chuyển thành 0.

Bảng **本周活动** hiển thị đào tạo **已完成** theo ngày hoàn thành trong tuần và đào tạo **进行中** ở tuần báo cáo hiện tại (thứ Bảy dùng tuần vừa kết thúc). Đào tạo đang tiến hành không có ngày hoàn thành hiển thị “—”; không đưa trạng thái hiện tại vào các tuần lịch sử. Hoạt động **员工关系** chỉ hiện **已完成**, loại trừ **进行中** và các bản ghi tư vấn/bất thường. Bảng có cột trạng thái, hiển thị toàn bộ dòng phù hợp, mới hoàn thành trước. Ảnh là ảnh đã lưu cùng hoạt động, có thể bấm để xem lớn; đóng phiên đăng nhập hoặc chuyển trang sẽ đóng cả ảnh đang xem. Báo cáo đọc trực tiếp dữ liệu đang lưu, không ghi đè hoặc tạo thêm bản ghi Firebase.

Trong chế độ chụp, nút **Tải ảnh báo cáo** xuất toàn bộ tổng quan và báo cáo của tuần đang chọn thành PNG. Vùng dựng ảnh dùng khung chứa riêng để tọa độ ngoài màn hình không bị sao chép vào nội dung SVG và tạo file chỉ có màu nền. Chờ ảnh hoạt động tải xong, kiểm tra nội dung canvas trước khi tải; lỗi dựng ảnh không báo thành công. Thoát chế độ chụp, chuyển trang hoặc đăng xuất hủy kết quả đang tạo.

Đào tạo và hoạt động quan hệ lao động đều lưu trường `completionDate`. Khi người dùng đổi trạng thái sang Đã hoàn thành và chưa điền ngày, form điền ngày hôm nay; có thể sửa lại trước khi lưu. Không tự gán ngày mới cho bản ghi cũ khi tải dữ liệu. Hoạt động quan hệ lao động cũ chưa có ngày hoàn thành dùng ngày diễn ra đã ghi; đào tạo không dùng ngày kế hoạch hoặc thời điểm cập nhật làm ngày hoàn thành. Bản ghi thiếu ngày có thông báo nhắc bổ sung trong module gốc. Ngày hoàn thành ở tương lai chưa được đưa vào số hoạt động đã diễn ra.

Làm theo [hướng dẫn Firebase từng bước](docs/FIREBASE_SETUP.md): tạo **Realtime Database** ở Locked mode, cấp service account role `roles/firebasedatabase.admin`, thêm `TASKS_DATABASE_URL` vào hosting rồi redeploy. Database dùng lại service account hiện có; khóa riêng chỉ nằm ở server. Rules mặc định từ chối truy cập trực tiếp từ trình duyệt. Người dùng nhập mật khẩu số dùng chung; các API xác minh cookie phiên có chữ ký và thời hạn. Firebase cũng lưu bộ đếm giới hạn thử mật khẩu để các máy chủ dùng chung hạn mức.

Chỉ báo **Đã kết nối thời gian thực** sau khi nhận được snapshot Firebase. Khi mất mạng, giao diện giữ dữ liệu gần nhất, báo đang kết nối lại và chặn ghi cho đến khi kết nối phục hồi. Khi đóng web, dữ liệu đã lưu vẫn tồn tại trên Firebase. Đăng xuất xóa nhiệm vụ live trong bộ nhớ trang, dừng kết nối và bỏ các kết quả trả về muộn. Các trang nhiệm vụ, dashboard và phân tích dùng cùng danh sách đồng bộ.

## Chạy toàn bộ API bằng Vercel CLI

Trên Vercel, `/api/modules`, `/api/seed-instructors` và `/api/training-plan` được rewrite nội bộ vào một Function `api/training.js`; đường dẫn frontend, kiểm tra phiên đăng nhập và các kho Firebase giữ nguyên. Dự án hiện tạo 11 Functions, trong giới hạn 12 của gói Hobby cho API không dùng framework. Khi thêm API mới, ưu tiên mở rộng bộ định tuyến phù hợp thay vì tạo mỗi chức năng một file trong `api/`. Chạy `npm test` để kiểm tra định tuyến và giới hạn số Function trước khi triển khai.

Để chạy frontend và chính các API của dự án trên máy mà không cần Vercel CLI, sau khi điền `.env` hoặc `.env.local`, dùng:

```sh
npm run dev:local
```

Mở `http://localhost:3000` và nhập mật khẩu đã đặt trong `ACCESS_PIN`. Máy chủ chỉ lắng nghe loopback, chỉ phục vụ frontend và các endpoint đã khai báo; không phục vụ `.env`, file khóa hoặc mã server. Giữ `npm run dev` cho frontend demo trên cổng 4173.

Để kiểm thử bằng môi trường Vercel CLI:

```sh
cp .env.example .env.local
npx vercel dev
```

Trên PowerShell dùng `Copy-Item .env.example .env.local`. `DATA_MODE=demo` cho chế độ mẫu. Chuyển sang `live` **sau khi hoàn tất** các bước Google bên dưới. Không có nút frontend để bỏ qua xác thực hoặc tự chuyển dữ liệu thật sang dữ liệu giả.

## Kết nối Google Sheets thật


1. Tạo/chọn Google Cloud project, bật **Google Sheets API**.
2. Tạo service account và khóa JSON. Chỉ lấy `client_email` và `private_key` để đưa vào biến môi trường phía server; không chép file JSON vào dự án.
3. Trong Google Sheets, Share riêng cho email service account với quyền **Viewer**. Không cần công khai file. Scope ứng dụng là `https://www.googleapis.com/auth/spreadsheets.readonly`.
4. Đặt mật khẩu số dùng chung (6–8 chữ số) trong biến máy chủ `ACCESS_PIN`. Giữ nguyên số 0 ở đầu nếu có. Người xem không cần tài khoản Google hay danh sách email được cấp quyền. Service account vẫn dùng để đọc Sheets và truy cập Firebase phía server.
5. Thiết lập các biến server:


| Biến | Ý nghĩa |
| --- | --- |
| `DATA_MODE` | `demo` hoặc `live` |
| `ACCESS_PIN` | Mật khẩu số dùng chung, 6–8 chữ số; chỉ đặt trên máy chủ |
| `SESSION_SECRET` | Khóa ký phiên từ 32 ký tự; nếu trống dùng khóa service account hiện có |
| `TASKS_DATABASE_URL` | Firebase Realtime Database dùng cho nhiệm vụ và bộ đếm thử mật khẩu |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Email service account đã được Share Viewer |
| `GOOGLE_PRIVATE_KEY` | PEM private key; chấp nhận `\n` hoặc xuống dòng thật |
| `DL_SPREADSHEET_ID`, `IDL_SPREADSHEET_ID` | Phần ID giữa `/d/` và `/edit` trong URL Sheets |
| `DL_SHEET_NAME`, `IDL_SHEET_NAME` | Tên tab, phân biệt với tên file |
| `DL_SHEET_RANGE`, `IDL_SHEET_RANGE` | Phạm vi trong tab, ví dụ `A1:Z2000` |

Hai ID có thể giống nhau với tên tab khác nhau, hoặc là hai file riêng. Frontend chỉ nhận độ dài mật khẩu, chế độ dữ liệu và trạng thái cấu hình từ `/api/config`; không nhận mật khẩu, khóa riêng hoặc ID Sheets. Các biến cũ `GOOGLE_CLIENT_ID` và `ALLOWED_EMAILS` không còn được sử dụng.

6. Ánh xạ nguồn nằm tại `config/sheets.config.js`. DL đọc bảng chéo trong tab `人力` theo mô tả bên dưới; IDL dùng cột `BU` và tỷ lệ đạt có định dạng phần trăm. Khi thay nguồn, cần kiểm tra lại cấu trúc và định nghĩa nghiệp vụ trước khi đổi ánh xạ hay thêm công thức.
7. Bật `DATA_MODE=live`, khởi động lại/redeploy. Chọn DL/IDL hoặc nhiệm vụ, nhập mật khẩu. Máy chủ kiểm tra mật khẩu và cấp cookie phiên; các API xác minh chữ ký và hạn dùng trước khi đọc hoặc ghi dữ liệu. Endpoint tuyển dụng chỉ cho phép đọc. Không có mật khẩu mặc định hay mật khẩu trong Git; thiếu cấu hình sẽ chặn truy cập.

### DL theo tuần từ Google Sheets

Nguồn DL: [Google Sheets báo cáo nhân lực](https://docs.google.com/spreadsheets/d/1yEd4cPF_VFZ9ilAwrGkRWxYCkr_o4N6LNKdgN_0leaU/edit), tab `人力`. Đã đối chiếu trực tiếp với nguồn và báo cáo Excel. Đặt `DL_SPREADSHEET_ID` theo ID trong liên kết, `DL_SHEET_NAME=人力`, `DL_SHEET_RANGE=A1:ZZ2000`, `DL_REPORT_YEAR=2026`. Cấu hình tên tab cũ `DL` tự chuyển sang `人力` cho nguồn DL này. Đọc bằng service account hiện có, chỉ quyền đọc, tự đồng bộ mỗi 60 giây và hỗ trợ làm mới thủ công.

- Bảng chéo: hàng 1 có `BU`, `日期` và các ngày; hàng 2 là nhãn tuần; hàng 3 là thứ trong tuần. Các khối BU1/BU3 có dòng `编制`, `在职`, `实际入职` hoặc `实际`, `离职`. Nhãn BU được nối tiếp trong cùng khối.
- Chu kỳ luôn từ thứ Bảy đến thứ Sáu, bao gồm cả hai ngày. Theo xác nhận của Bảo, **本周入职** cộng trực tiếp hàng **实际入职** của BU1 và **实际** của BU3; hai nhãn này cùng chỉ số nhận việc thực tế. Không lấy hàng `入职` và không tự tính lại từ `入职 − 放弃`. Thiếu hàng/ô nhận việc thực tế thì giữ thiếu, không quay lại số nhận việc thô. Nghỉ việc vẫn cộng dòng `离职`; **在职** vẫn lấy hàng `在职`. Số tuần có ghi số ngày đã nhập trên 7 ngày; ô trống giữ trạng thái thiếu, không tự coi là 0. Ngày tương lai chưa được cộng vào số tuần. Đối chiếu nguồn cho tuần 28/11–04/12/2026: BU1 nhận việc 0, BU3 nhận việc 44, tổng 44; tại chức tổng 2.896.
- Trong một tuần, tại chức và biên chế lấy cùng ngày có số tại chức mới nhất cho cả hai BU. Không cộng biên chế/tại chức qua nhiều ngày, không lấy ngày của tuần khác. Nếu một BU chưa có số cùng ngày, tổng giữ trống.
- `满编率 = 在职 / 编制 × 100%`. Tổng cộng BU1 và BU3 trước khi chia, không lấy trung bình hai tỷ lệ. Dòng tổng trong nguồn không được cộng lặp; tổng do công thức nguồn biến ô trống thành 0 không được coi là số liệu thật. Mẫu số 0 hoặc thiếu dữ liệu hiển thị `—`.
- Bảo xác nhận giá trị số `2.019` của `编制 BU3` nghĩa là **2019 người**, tổng biên chế **2959**. Adapter sửa đúng giá trị nguồn này; các số nguyên đã đúng giữ nguyên, số người thập phân khác báo thiếu/không hợp lệ. Google Sheet không bị sửa.
- Mặc định hiển thị tuần gần nhất có số tại chức thực tế và luôn ghi rõ khoảng ngày. Nếu nguồn chưa có tuần hiện tại, có thông báo và vẫn cho chọn tuần hiện tại để thấy các chỉ số chưa có dữ liệu. Chọn BU hoặc đổi tuần cập nhật cùng lúc KPI, thẻ BU, biểu đồ và bảng ngày.
- Tiêu đề dạng `11月28` dùng `DL_REPORT_YEAR` cho năm của ngày đầu tiên; qua tháng 12 sang tháng 1 tăng năm. Khi nguồn bắt đầu kỳ của năm mới, cập nhật biến này (hoặc dùng tiêu đề ngày đầy đủ cả năm). Thứ trong nguồn được kiểm tra để tránh gán sai năm. Cột ngày trùng hoặc dòng chỉ số trùng bị từ chối.

Bảng DL phẳng cũ vẫn được nhận diện và xử lý theo quy tắc bảng phẳng bên dưới. Các phép cộng theo tuần và công thức đủ biên chế chỉ áp dụng cho bảng chéo DL; không thay cách tổng hợp IDL.

### Định dạng IDL chi tiết theo HR.xlsx

IDL tự nhận cấu trúc chi tiết có cột `招募需求`: BU, 部门, 课别, 岗位, 职级, 招募需求, 流程中, 已入职, 待招募, 招募达成率, 增补单号, 开始日期. Nhãn ô gộp được nối tiếp trong cùng BU/bộ phận; không điền số cho ô chỉ số trống. Dòng `小计` gắn với BU phía trên; `合计` là tổng nguồn. Khi chưa chọn tháng, KPI dùng tổng nguồn và biểu đồ BU dùng các dòng cộng theo BU, giữ nguyên tỷ lệ nguồn. `已入职` là **đã nhận việc**, không phải số đang tại chức.

Bộ chọn **截至月份** cộng dồn các yêu cầu có `开始日期` hợp lệ đến hết tháng được chọn, kể cả yêu cầu từ các năm trước; bộ lọc BU áp dụng cùng phạm vi. Chỉ cộng các dòng chi tiết, loại dòng tổng/cộng BU để không đếm lặp; chỉ số thiếu giữ `—`, số 0 giữ nguyên. Tỷ lệ cộng dồn = tổng đã nhận việc / tổng nhu cầu; nhu cầu bằng 0 thì tỷ lệ là `—`. **Số đã nhận việc/còn tuyển dùng giá trị hiện tại của các yêu cầu**, không phải trạng thái lịch sử tại cuối tháng. Yêu cầu thiếu hoặc sai ngày bắt đầu không nằm trong số cộng dồn và có thông báo số lượng. Đặt lại bộ lọc để trở về tổng nguồn hiện tại.

Bấm ô **待招募** mở hộp chi tiết các yêu cầu còn tuyển trong đúng phạm vi tháng/BU đang chọn, gồm BU, bộ phận, tên vị trí, cấp bậc và số còn tuyển. Danh sách cập nhật theo đồng bộ, đóng bằng nút đóng hoặc Esc; rời trang hoặc đăng xuất xóa hộp chi tiết. Khung **在招岗位** riêng đã được bỏ.

File Excel cục bộ dùng để đối chiếu định dạng. Đồng bộ thật vẫn đọc tab IDL trong Google Sheets theo cấu hình hiện tại; khi tab đó dùng định dạng chi tiết này, API và giao diện tự nhận diện. Nguồn DL và định dạng IDL bảng phẳng cũ vẫn được hỗ trợ.

### Biên chế Trung – Việt trong IDL

Bảng biên chế giữ số liệu tháng 1–11 từ ảnh, gồm tổng 越南立铠 và BU1, BU3, 周边; tháng 12 để trống cho nhập tay. Ba thẻ bộ phận phía trên tính **中干满编率 = 派驻 ÷ 编制 × 100%** và **越干满编率 = 在职 ÷ 编制 × 100%** theo tháng được chọn; đổi tháng sẽ cập nhật cả tỷ lệ và thanh hiển thị. Nếu tháng đó thiếu số hoặc mẫu số bằng 0, từng tỷ lệ dùng cặp số liệu đầy đủ gần nhất trước đó và ghi rõ tháng nguồn; không lấy dữ liệu của tháng sau. Nếu không có kỳ tính được thì hiện `—`. Tỷ lệ vượt 100% giữ nguyên. Tỷ lệ Trung–Việt lịch sử giữ nguyên từ ảnh; tháng nhập mới tính 越干在职 ÷ 中干派驻.

Chọn bất kỳ tháng nào rồi **Sửa số liệu kỳ này**, hoặc **Thêm kỳ số liệu** để nhập tháng mới. Các tháng 1–11 cũng sửa được; biểu mẫu điền sẵn số gốc, bản đã lưu thay thế đúng cột tháng tương ứng khi mở lại. Năm của bảng tham chiếu cố định là 2026 để bản chỉnh sửa không bị tách sang năm khác khi qua năm mới. Bản live lưu chung bằng API `/api/staffing` tại Firebase `/vnhr/staffingPeriods`, dùng cấu hình và phiên mật khẩu hiện có; không ghi vào Google Sheets. Nút làm mới tải lại dữ liệu đã lưu và kiểm tra phiên bản ngăn ghi đè khi hai người cùng sửa. Bản demo lưu riêng tại LocalStorage `vnhr.demo.staffing.v1`. Dòng tổng nhập riêng, không tự cộng lại các số liệu lịch sử trong ảnh.

### Ánh xạ bảng phẳng

`headerRow` là dòng tiêu đề **tương đối với phạm vi trả về**, bắt đầu từ 1. Ví dụ phạm vi `A5:Z2000` và `headerRow: 1` nghĩa là dòng tiêu đề ở hàng 5 của bảng gốc. Cột được tìm theo tên đã normalize/trim, không phụ thuộc thứ tự. Alias Trung/Việt/Anh được khai báo một nơi; có thể override riêng từng module trong `getSheetConfig`.

| Trường | Alias Trung mặc định | Kiểu |
| --- | --- | --- |
| `group` | 组别 hoặc BU | Chuỗi; IDL bắt buộc, DL có nhãn phạm vi mặc định |
| `date` | 日期 | Ngày |
| `week` | 周次 | Chuỗi tùy chọn |
| `rowType` | 数据类型 | `snapshot` / `daily` / `weekly` hoặc 汇总 / 每日 / 每周 |
| `budget` | 编制 | Số |
| `active` | 在职 | Số |
| `demand` | 招聘需求 hoặc 本周招聘需求 | Số |
| `newHires` | 每日新招聘人数 | Số |
| `hired` | 已招聘 | Số |
| `pending` | 待招聘 | Số |
| `achievement` | 达成率 | Tỷ lệ |

- Thiếu `rowType` được xem là `snapshot`; cột loại dòng có giá trị lạ sẽ bị bỏ qua và báo cảnh báo. Dòng trắng được bỏ qua. Cột ngoài danh sách không được trả về frontend. Thiếu cột nhóm, thiếu toàn bộ chỉ số hoặc trùng alias bị từ chối.
- Riêng nguồn DL hiện tại không có cột nhóm: cấu hình `defaultGroup: 'DL'` chỉ gắn nhãn phạm vi module, không tạo số liệu hoặc cộng các ngày. Nếu nguồn có cột nhóm thì dùng giá trị nguồn; ô nhóm trống không được tự điền. IDL nhận `BU` làm alias cho nhóm và vẫn yêu cầu cột này.
- IDL dùng `percentScale: 'fraction'` vì đã kiểm tra định dạng ô nguồn là `PERCENT`; số API trả về `0.8` hiển thị 80%. Không tự tính tỷ lệ từ số đã tuyển/nhu cầu. Các cột không áp dụng cho module và cột loại dòng tùy chọn không tạo cảnh báo thiếu trường.
- Ô trống/không hợp lệ là `null` và hiển thị `—`, không thay bằng 0. Số 0 hợp lệ vẫn giữ nguyên.
- Số đọc bằng `UNFORMATTED_VALUE`; ngày serial Sheets được đổi sang ISO. Chuỗi ngày hỗ trợ ISO và DMY/MDY theo `dateOrder`. Với sheet khác định dạng, điều chỉnh mapper có kiểm thử trước.
- Tỷ lệ có `%` được chia 100. Số trần theo `percentScale`: `percent` nghĩa là `80` → 80%; `fraction` nghĩa là `0.8` → 80%. **Sheets thường lưu ô định dạng phần trăm dưới dạng fraction**; hãy xác nhận và chuyển sang `fraction` nếu phù hợp. Không đoán tỷ lệ dựa trên giá trị.
- Dòng tổng nhận diện bằng `totalLabels`. KPI lấy dòng tổng duy nhất tại ngày snapshot mới nhất trong phạm vi lọc; nếu chỉ có một dòng thì dùng dòng đó. Nếu nhiều dòng mà không có tổng duy nhất, KPI hiển thị `—`. Không cộng lặp, không lấy tổng của nhiều ngày và không tự suy ra tỷ lệ hay nhu cầu.
- Biểu đồ so sánh nhóm bỏ dòng tổng; biểu đồ ngày/tuần dùng đúng các dòng `daily`/`weekly`. Riêng DL có thể lấy trực tiếp trường tuyển mới từ snapshot có ngày khi không có dòng `daily`, không cộng hoặc nhân bản dữ liệu. Mỗi mốc thời gian cần một dòng tổng rõ ràng hoặc một dòng duy nhất; nếu mơ hồ thì để trống điểm. Không tự cộng nhu cầu tuần lặp lại ở các ngày; nếu chưa có dòng `weekly` rõ ràng thì biểu đồ tuần giữ trạng thái trống.
- Nếu nguồn thật có dạng bảng chéo, ô gộp, nhiều bảng trong một tab hoặc cấu trúc khác, cần phân tích và cập nhật adapter trước; không coi mapping mẫu là đã phù hợp mọi sheet.

## Cấu hình giao diện và đồng bộ

`config/app.config.js`: locale mặc định `zh-CN`, múi giờ Việt Nam UTC+7, `syncIntervalMs=60000`, `staleAfterMs=120000`, `retryMaxMs=300000`, timeout 20 giây.

Chọn **简体中文 / Tiếng Việt** trên thanh đầu trang để đổi ngôn ngữ ngay, không tải lại trang. Lựa chọn được lưu trong LocalStorage tại `vnhr.ui.locale` và áp dụng lại khi mở ứng dụng; các tab đang mở cùng trình duyệt cũng nhận thay đổi. Khi trình duyệt không cho lưu, vẫn chuyển được ngôn ngữ trong phiên hiện tại. Biểu mẫu đang nhập, bộ lọc và dữ liệu nhiệm vụ không bị đặt lại.

Nhãn dùng chung và bộ chuyển ngôn ngữ nằm trong `js/i18n.js`; bản dịch tiếng Việt nằm trong `js/locales/vi.js`. Ngày, số, nhãn biểu đồ, thông báo, biểu mẫu và tiêu đề CSV theo ngôn ngữ đã chọn. Tên công việc/nội dung người dùng nhập, tên người phụ trách, tên nhóm và giá trị gốc từ Google Sheets được giữ nguyên; chuyển ngôn ngữ chỉ đổi phần giao diện. Nội dung mẫu bằng tiếng Trung cũng được giữ như nội dung dữ liệu. Các thuộc tính `data-user-content`, `data-source-content` và `data-no-translate` bảo vệ những vùng này khỏi xử lý bản dịch. Kiểm thử DOM dùng LinkeDOM chỉ trong môi trường phát triển, không được đưa vào frontend.

Các trạng thái đồng bộ: 正在同步, 同步成功, 同步失败, 数据可能已过期. Không xóa số liệu gần nhất khi Google/API bị gián đoạn. Dữ liệu live chỉ giữ trong RAM của trang. Phiên đăng nhập dùng cookie HttpOnly; mật khẩu không lưu trong LocalStorage hay SessionStorage và không được trả về frontend.

Đăng nhập được xác nhận qua `POST /api/session` trước khi hiển thị thành công và bắt đầu tải dữ liệu. Máy chủ tạo cookie phiên có chữ ký, `HttpOnly`, `SameSite=Strict` và `Secure` trên HTTPS (tên cookie `__Host-vnhr_session`), tối đa một giờ. Khi F5 hoặc mở lại trang, frontend gọi `GET /api/session` để khôi phục phiên còn hạn. Các thao tác ghi dùng cookie phải có header `X-VNHR-Request: 1` và origin khớp với ứng dụng. Mật khẩu chỉ gửi trong JSON body qua HTTPS, không qua URL hoặc header Authorization.

Giới hạn đăng nhập được lưu bằng ghi có điều kiện Firebase tại `/vnhr/auth/pinAttempts/`, tách khỏi nhiệm vụ: tối đa 5 lần thử cho một địa chỉ trong 15 phút và 100 lần thử toàn hệ thống trong cùng cửa sổ. Mọi lần thử đều tính hạn mức, kể cả thành công; hết hạn mức trả HTTP 429 cùng `Retry-After`. Máy chủ lưu mã băm của địa chỉ, không lưu IP thô hay mật khẩu. Firebase không sẵn sàng thì đăng nhập bị chặn; không bỏ qua giới hạn hoặc quay về kiểm tra ở frontend. Trên Vercel dùng header do nền tảng cung cấp; local chỉ dùng địa chỉ socket. [Tài liệu request headers Vercel](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for).

Cookie được ký bằng khóa suy ra từ `GOOGLE_PRIVATE_KEY` đã có và mật khẩu hiện tại. Có thể đặt riêng `SESSION_SECRET` từ 32 ký tự ngẫu nhiên trở lên để tách khóa phiên. Đổi mật khẩu hoặc khóa ký làm các phiên cũ mất hiệu lực. Khi đăng xuất, frontend dừng đồng bộ, xóa dữ liệu live trong RAM và gọi `DELETE /api/session` để xóa cookie; chỉ báo thành công khi máy chủ xác nhận. Nếu mất mạng, SessionStorage chỉ lưu cờ `vnhr.session.logoutPending` (không chứa mật khẩu), để lần mở lại tiếp tục xóa phiên trước khi thử khôi phục. Phiên hết hạn có thông báo riêng yêu cầu nhập lại mật khẩu. Các trạng thái này hỗ trợ cả tiếng Việt và tiếng Trung.

## Kiểm tra và build

Mục **员工关系 → 咨询与异常处理** dùng sổ tư vấn/khiếu nại có thể chỉnh sửa, khởi tạo từ 85 dòng của `员工访谈疑问.xlsx` (01/11–10/12/2026). Bảng chi tiết lọc theo tuần báo cáo thứ Bảy–thứ Sáu, phân loại, tiến độ hoặc tìm kiếm; chọn **全部记录** để xem cả lịch sử. Có thể thêm ca, sửa toàn bộ trường gốc và nhập Excel bổ sung. Nhập lại cùng file sẽ bỏ qua các dòng đã có và giữ các chỉnh sửa hiện tại. Biểu đồ phân loại, nghiệp vụ, vấn đề và trạng thái xử lý cùng lấy từ sổ này và cập nhật ngay sau khi lưu.

Dữ liệu gốc nằm trong `server/relations-cases-seed.js`, chỉ được trả sau xác thực, không đi vào `public/` hoặc gói JavaScript trình duyệt. Lần sửa/nhập đầu tiên lưu toàn bộ sổ vào Firebase tại `/vnhr/relationsCases/registry`; các lần mở sau dùng dữ liệu đã lưu. Cùng dùng cấu hình service account và `TASKS_DATABASE_URL` sẵn có. Ghi có revision và ETag để tránh ghi đè khi nhiều người sửa. Chế độ demo dùng sổ riêng trong trình duyệt, không chứa dữ liệu thật.

Frontend tải sổ một lần mỗi phiên và khi bấm làm mới; đổi tuần/lọc/phân trang/tính biểu đồ không gọi API, lưu nhập Excel chỉ dùng một PUT. Hai URL `/api/relations-cases` và `/api/relations-summary` được định tuyến vào Function `api/training.js` sẵn có; tổng số entrypoint deploy là **10**. URL summary cũ được giữ để tương thích nhưng giao diện mới không gọi/poll Google Sheets. Bản ghi thủ công cũ được giữ trong phần thu gọn riêng.

Để tạo lại dữ liệu khởi tạo khi chưa có sổ trong Firebase: `node scripts/import-relations.mjs "đường-dẫn-file.xlsx"`. Lệnh này chỉ cập nhật seed trong repo, không thay dữ liệu đang lưu trên Firebase.

```sh
npm run check
npm test
npm run build
```

Kiểm thử tập trung vào mapper, null/0, tổng hợp không cộng trùng, đồng bộ/lỗi/cạnh tranh yêu cầu, phân quyền server, ngăn rò rỉ lỗi, vòng đời và lưu trữ nhiệm vụ, CSV. Build sao chép **chỉ frontend** vào `public/`, không đưa `server/`, cấu hình Sheets hoặc `.env` vào thư mục public. Các endpoint server được Vercel build riêng từ `api/`.

## Triển khai Vercel

1. Đưa repo lên GitHub sau khi kiểm tra `.gitignore`. Không commit `.env*` hay private key; `.env.example` chỉ chứa tên biến trống.
2. Import vào Vercel, Framework Preset **Other**, Build Command `npm run build`, Output Directory `public` (đã có trong `vercel.json`).
3. Thiết lập Environment Variables riêng cho Preview/Production. Để `DATA_MODE=demo` trong bản demo; bật `live` khi `ACCESS_PIN`, service account, Firebase và mapping đã sẵn sàng. Đặt mật khẩu trên hosting trước khi triển khai mã mới, rồi redeploy để áp dụng.
4. Deploy hoặc chạy `npx vercel` / `npx vercel --prod` khi đã đăng nhập Vercel và chọn đúng project.
5. Với môi trường live, kiểm tra đúng mật khẩu mới đọc được dữ liệu, sai mật khẩu nhận 401, quá số lần thử nhận 429 và request không cookie phiên nhận 401. Thử F5 vẫn giữ phiên; đăng xuất xong F5 yêu cầu mật khẩu. API đặt `Cache-Control: private, no-store`.

Đã thử đọc hai nguồn Google Sheets thật và đối chiếu ánh xạ, không ghi vào bảng nguồn. Kiểm thử đăng nhập, khôi phục phiên, đăng xuất, giới hạn thử mật khẩu và quyền API trong môi trường local; kiểm tra bản hosting sau khi triển khai.

## Cấu trúc

```text
index.html
css/                  giao diện và responsive
js/                   navigation, dashboard, tasks, charts, sync, api, auth
data/mock-data.js     dữ liệu mẫu tách biệt
api/                  Vercel Functions: config, session, dl, idl, tasks, tasks-stream
server/               Google Sheets chỉ đọc, Firebase, mapper, xác thực
docs/FIREBASE_SETUP.md cấu hình và kiểm tra nhiệm vụ realtime
config/               cấu hình app công khai và Sheets chỉ dành server
assets/images/        logo SVG
assets/vendor/        thư viện tạo khi npm install (ignored)
scripts/              dev server, vendor, build, syntax check
test/                 kiểm thử Node.js
public/               frontend build (ignored)
```

Tài liệu gốc: [Google Sheets values.get](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get), [Sheets scopes](https://developers.google.com/workspace/sheets/api/scopes), [Vercel Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js).
