# Nhắc việc qua Outlook

Bản live dùng Firebase tại vnhr/workItems/board. Tất cả người đăng nhập bằng PIN chung đều có thể xem và sửa danh sách. Chỉ lưu nội dung phù hợp để chia sẻ với nhóm và gửi qua email. ALL gửi riêng cho cả năm thành viên. Bản demo chỉ lưu trong trình duyệt.

## Cấu hình cho IT

1. Đăng ký ứng dụng Microsoft Entra một tenant có quyền gửi thư từ Ducky_Fan@casetekcorp.com qua Microsoft Graph. Dùng [Exchange Online Application RBAC](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac) với vai trò Application Mail.Send giới hạn ở hộp thư này. Tránh cấp thêm quyền Mail.Send toàn tổ chức trong Entra vì các quyền cộng dồn. Kiểm tra phạm vi với Test-ServicePrincipalAuthorization cho cả hộp thư được cấp và hộp thư ngoài phạm vi.
2. Trong Vercel Production, đặt MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET (giá trị bí mật), CRON_SECRET (chuỗi ngẫu nhiên riêng ít nhất 32 byte). Giữ cấu hình Firebase và DATA_MODE=live hiện có. Không đưa bí mật vào trình duyệt, Git hay chat.
3. Triển khai với WORK_REMINDERS_ENABLED=false. Đăng nhập trên máy có danh sách cũ, mở 工作事项, kiểm tra rồi bấm Lưu. Khi chưa có bảng chung, ứng dụng hiển thị bản lưu trên máy để người dùng duyệt. Nếu đã có bảng chung, các bản cũ trên máy khác vẫn ở localStorage với khóa vnhr.work-items.v1 và không tự gộp. Tải lại để kiểm tra dữ liệu chung và địa chỉ thành viên trong server/work-items.js.
4. Khi đã duyệt, đặt WORK_REMINDERS_ENABLED=true và triển khai lại. Xác nhận lịch /api/work-reminders trên Vercel. Lịch 0 1 * * * tương ứng 08 giờ Việt Nam hằng ngày. Độ chính xác phụ thuộc gói Vercel. Đặt lại false và triển khai lại để tắt.

## Vận hành

Thư tổng hợp dùng tiến độ đã lưu dưới 100% và ngày hạn hợp lệ từ hôm nay cộng hai ngày trở về trước, bao gồm việc quá hạn. Kiểm tra nhật ký [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) và thư đã gửi. [Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0) trả về 202 khi tiếp nhận, chưa xác nhận phát thư.

Mỗi người được đánh dấu tại vnhr/workItems/dispatch theo ngày và vị trí trong danh sách trước khi gọi Graph. Giữ nguyên thứ tự thành viên trong ngày. Nếu lỗi sau khi đánh dấu, hệ thống không tự gửi lại cho người đó trong ngày để tránh trùng. Kiểm tra thư đã gửi và nhắc thủ công khi cần. Mã 502 báo có ít nhất một lượt lỗi, 503 báo lỗi dịch vụ hoặc cấu hình.
