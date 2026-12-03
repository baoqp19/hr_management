# Bật đồng bộ nhiệm vụ theo thời gian thực

Nhiệm vụ được lưu bền trong **Firebase Realtime Database**. Khi thêm, sửa hoặc xóa, Firebase đẩy thay đổi qua API của ứng dụng đến những người đang mở web. Google Sheets vẫn là nguồn tuyển dụng chỉ đọc, cập nhật mỗi 60 giây.

## 1. Tạo database

1. Vào [Firebase Console](https://console.firebase.google.com/), chọn **Add project**. Chọn project Google Cloud đang dùng cho ứng dụng nếu muốn dùng chung service account. Nếu giao diện có **Add Firebase to Google Cloud project**, chọn mục đó.
2. Vào **Build → Realtime Database → Create Database**. Chọn vùng phù hợp, ví dụ Singapore (`asia-southeast1`) nếu được cung cấp.
3. Chọn **Locked mode** khi tạo. Trong tab **Rules**, dùng nội dung của [`firebase.database.rules.json`](../firebase.database.rules.json), rồi Publish:

   ```json
   {
     "rules": {
       ".read": false,
       ".write": false
     }
   }
   ```

   Trình duyệt chỉ gọi API ứng dụng. Máy chủ dùng OAuth của service account để truy cập database; không cần mở quyền đọc/ghi công khai và không cần cấu hình Firebase Authentication cho luồng này.
4. Trong tab **Data**, sao chép URL database ở đầu trang, ví dụ:

   ```text
   https://ten-project-default-rtdb.asia-southeast1.firebasedatabase.app
   ```

   Đây là URL gốc của **Realtime Database**, không phải URL trang Console hoặc Cloud Firestore. Không thêm `/vnhr/tasks.json`, tham số hoặc đường dẫn vào biến cấu hình.

## 2. Cấp quyền cho máy chủ

1. Trong Google Cloud Console của project chứa database, vào **IAM & Admin → IAM → Grant Access**.
2. Thêm email service account đang dùng trong biến `GOOGLE_SERVICE_ACCOUNT_EMAIL` của ứng dụng.
3. Cấp role **Firebase Realtime Database Admin** (`roles/firebasedatabase.admin`), rồi Save. Role này cần thiết cho API máy chủ đọc/ghi database.

Ứng dụng dùng lại `GOOGLE_SERVICE_ACCOUNT_EMAIL` và `GOOGLE_PRIVATE_KEY` đang đọc Google Sheets. Khóa riêng chỉ đặt trong biến môi trường máy chủ. Người xem nhập mật khẩu dùng chung `ACCESS_PIN`; mỗi thao tác đọc, ghi và mở kết nối realtime kiểm tra cookie phiên có chữ ký. Tải lại trang sẽ khôi phục phiên còn hạn. Firebase cũng lưu bộ đếm thử mật khẩu tại `/vnhr/auth/pinAttempts/`, tách khỏi dữ liệu nhiệm vụ.

## 3. Cấu hình hosting

Trong **Vercel → Project → Settings → Environment Variables**, thêm cho môi trường Production:

```dotenv
DATA_MODE=live
TASKS_DATABASE_URL=https://ten-project-default-rtdb.asia-southeast1.firebasedatabase.app
```

Giữ `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` và cấu hình Sheets; thêm `ACCESS_PIN` với mật khẩu số 6–8 chữ số. Sau khi cập nhật, **Redeploy**. Với Render, thêm cùng các biến trong **Environment**, rồi khởi động lại dịch vụ Node.js phục vụ API; một Static Site đơn thuần không chạy các API này.

Để thử trên máy, thêm `TASKS_DATABASE_URL` vào `.env` hoặc `.env.local`, rồi chạy lại:

```sh
npm run dev:local
```

Không cần thêm biến Firebase công khai, API key Firebase hoặc URL database vào mã frontend.

## 4. Kiểm tra thực tế

1. Mở cùng URL triển khai trên hai máy hoặc hai trình duyệt. Nhập mật khẩu dùng chung đã cấu hình.
2. Vào **Nhiệm vụ**. Cả hai phải hiện **Đã kết nối thời gian thực**.
3. Tạo nhiệm vụ ở máy A: máy B tự xuất hiện nhiệm vụ mà không F5. Sửa hoặc xóa ở B: A tự nhận thay đổi.
4. Đóng cả hai trang rồi mở lại và đăng nhập: nhiệm vụ đã lưu vẫn còn, nhiệm vụ đã xóa không quay lại.
5. Mở cùng một nhiệm vụ ở cả hai máy rồi lưu hai phiên bản khác nhau: phiên bản cũ bị từ chối với thông báo mở lại nhiệm vụ, tránh ghi đè thay đổi của người khác.
6. Ngắt mạng: giao diện báo mất kết nối. Thao tác chưa được máy chủ xác nhận không hiển thị là đã lưu. Khi mạng phục hồi, web tự tải trạng thái mới nhất.

API đóng luồng sau khoảng 25 giây để phù hợp giới hạn hàm serverless, rồi frontend tự nối lại và nhận snapshot mới nhất. Đây là kết nối đẩy sự kiện từ Firebase, không phải đọc lại danh sách nhiệm vụ theo chu kỳ 60 giây.

## 5. Giữ và nhập nhiệm vụ cũ

Dữ liệu ở khóa `vnhr.demo.tasks.v1` của trình duyệt cũ được giữ nguyên. Khi dùng bản live trên đúng trình duyệt và tên miền cũ, giao diện cho phép **Xuất nhiệm vụ cũ** hoặc **Nhập nhiệm vụ cũ** sau khi kết nối realtime sẵn sàng.

Nhập là thao tác chủ động, không tự đưa dữ liệu mẫu lên database. Danh sách nhập gồm những nhiệm vụ hiện còn trong trình duyệt, kể cả nhiệm vụ mẫu nếu chưa xóa. ID nhập cố định giúp chống tạo bản sao khi nhập lại. Sau khi nhập thành công, bản gốc vẫn còn trong trình duyệt làm dự phòng. Nếu đã đổi tên miền, cần mở lại tên miền cũ để xuất dữ liệu trước.

## Xử lý cấu hình lỗi

- **Chưa cấu hình dữ liệu nhiệm vụ dùng chung:** kiểm tra `TASKS_DATABASE_URL`, service account và redeploy.
- **Máy chủ chưa có quyền truy cập Firebase:** kiểm tra role đã cấp cho đúng service account trong đúng project chứa database.
- **Không kết nối được:** kiểm tra URL database, trạng thái database và kết nối mạng. Không sửa rules thành công khai để xử lý lỗi.
- **Không vào được bằng mật khẩu:** kiểm tra `ACCESS_PIN` trên đúng môi trường hosting và redeploy sau khi đổi. Nếu HTTP 429, chờ theo `Retry-After`; nếu dịch vụ xác thực không sẵn sàng, kiểm tra quyền server đọc/ghi Firebase.

Tham khảo: [Tạo Realtime Database](https://firebase.google.com/docs/database/web/start), [OAuth service account](https://firebase.google.com/docs/database/rest/auth), [Realtime REST streaming](https://firebase.google.com/docs/database/rest/retrieve-data#section-rest-streaming), [Conditional writes](https://firebase.google.com/docs/database/rest/save-data#section-conditional-requests), [Firebase database IAM roles](https://docs.cloud.google.com/iam/docs/roles-permissions/firebasedatabase).
