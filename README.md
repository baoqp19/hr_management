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
- DL có biểu đồ biên chế/tại chức, tuyển mới theo ngày, nhu cầu theo tuần. IDL có so sánh biên chế/tại chức, nhu cầu/đã tuyển, tỷ lệ đạt và tiến độ.
- Đồng bộ mặc định 60 giây, nút làm mới, chống yêu cầu trùng trong mỗi module; thất bại tăng thời gian chờ đến tối đa 5 phút. Dữ liệu thành công gần nhất được giữ trong bộ nhớ phiên; lỗi lần đầu hiển thị trạng thái chưa có dữ liệu. Đăng xuất xóa dữ liệu tuyển dụng trong bộ nhớ và bỏ kết quả của yêu cầu còn đang chạy.

Không có ảnh tham chiếu trong tệp yêu cầu nhận được; giao diện hiện tại dựa trên mô tả sidebar navy, header trắng và nền nội dung xanh nhạt.

## Bật nhiệm vụ realtime

Đào tạo (`培训`) và quan hệ nhân viên (`员工关系`) dùng chung cấu hình Firebase và phiên đăng nhập hiện có. Chọn **Thêm đào tạo** hoặc **Thêm việc quan hệ nhân viên**, hoặc nút **Sửa** ở từng dòng để cập nhật nội dung, loại, người phụ trách, ngày dự kiến, trạng thái và số người dự kiến của đào tạo (để trống nếu chưa có số; 0 là số thực tế). Bản live lưu qua API `/api/modules` vào `/vnhr/moduleEntries`; bản demo có dữ liệu mẫu và lưu riêng tại LocalStorage `vnhr.demo.modules.v1`. Bản live bắt đầu bằng danh sách trống, không trộn dữ liệu mẫu. Sau khi lưu, danh sách, KPI và dashboard cập nhật; dùng **Tải lại** để nhận thay đổi từ máy khác. Kiểm tra phiên bản ngăn ghi đè khi nhiều người cùng sửa. Không cần thêm biến môi trường hay mở quyền Firebase cho trình duyệt.

Làm theo [hướng dẫn Firebase từng bước](docs/FIREBASE_SETUP.md): tạo **Realtime Database** ở Locked mode, cấp service account role `roles/firebasedatabase.admin`, thêm `TASKS_DATABASE_URL` vào hosting rồi redeploy. Database dùng lại service account hiện có; khóa riêng chỉ nằm ở server. Rules mặc định từ chối truy cập trực tiếp từ trình duyệt. Người dùng nhập mật khẩu số dùng chung; các API xác minh cookie phiên có chữ ký và thời hạn. Firebase cũng lưu bộ đếm giới hạn thử mật khẩu để các máy chủ dùng chung hạn mức.

Chỉ báo **Đã kết nối thời gian thực** sau khi nhận được snapshot Firebase. Khi mất mạng, giao diện giữ dữ liệu gần nhất, báo đang kết nối lại và chặn ghi cho đến khi kết nối phục hồi. Khi đóng web, dữ liệu đã lưu vẫn tồn tại trên Firebase. Đăng xuất xóa nhiệm vụ live trong bộ nhớ trang, dừng kết nối và bỏ các kết quả trả về muộn. Các trang nhiệm vụ, dashboard và phân tích dùng cùng danh sách đồng bộ.

## Chạy toàn bộ API bằng Vercel CLI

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

6. Ánh xạ nguồn nằm tại `config/sheets.config.js`. Cấu hình hiện tại đã được đối chiếu với hai nguồn đang cấu hình: DL gồm ngày, tuần, biên chế, tại chức, nhu cầu trong tuần, tuyển mới mỗi ngày; IDL dùng cột `BU` và tỷ lệ đạt có định dạng phần trăm. Khi thay nguồn, cần kiểm tra lại cấu trúc và định nghĩa nghiệp vụ trước khi đổi ánh xạ hay thêm công thức.
7. Bật `DATA_MODE=live`, khởi động lại/redeploy. Chọn DL/IDL hoặc nhiệm vụ, nhập mật khẩu. Máy chủ kiểm tra mật khẩu và cấp cookie phiên; các API xác minh chữ ký và hạn dùng trước khi đọc hoặc ghi dữ liệu. Endpoint tuyển dụng chỉ cho phép đọc. Không có mật khẩu mặc định hay mật khẩu trong Git; thiếu cấu hình sẽ chặn truy cập.

### Định dạng IDL chi tiết theo HR.xlsx

IDL tự nhận cấu trúc chi tiết có cột `招募需求`: BU, 部门, 课别, 岗位, 职级, 招募需求, 流程中, 已入职, 待招募, 招募达成率, 增补单号, 开始日期. Nhãn ô gộp được nối tiếp trong cùng BU/bộ phận; không điền số cho ô chỉ số trống. Dòng `小计` gắn với BU phía trên; `合计` là tổng nguồn. KPI dùng tổng nguồn, biểu đồ BU dùng các dòng cộng theo BU, bảng giữ nguyên chi tiết và dòng tổng; không cộng lặp hay tính lại tỷ lệ. `已入职` là **đã nhận việc**, không phải số đang tại chức. Ngày bắt đầu của yêu cầu không được coi là ngày snapshot mới nhất; bộ lọc ngày áp dụng theo ngày bắt đầu, không tự tổng hợp những dòng chi tiết được lọc.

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
