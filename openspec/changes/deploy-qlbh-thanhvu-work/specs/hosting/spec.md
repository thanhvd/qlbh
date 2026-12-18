# Spec Delta

## Purpose

Mô tả cách app được phục vụ ở môi trường thật trên VPS dùng chung: truy cập HTTPS tại tên miền qua reverse proxy chung, định tuyến SPA/API/WebSocket, không lộ dịch vụ nội bộ, sao lưu DB có mã hoá và deploy có quay lui.

## ADDED Requirements

### Requirement: Truy cập qua HTTPS tại tên miền
App SHALL được phục vụ tại `https://qlbh.thanhvu.work` với chứng chỉ TLS hợp lệ do reverse proxy dùng chung của VPS (Nginx Proxy Manager) cấp và gia hạn. Request HTTP thường MUST được chuyển hướng sang HTTPS. Phản hồi SHALL kèm header `Strict-Transport-Security`.

#### Scenario: Mở bằng HTTPS
- **WHEN** người dùng mở `https://qlbh.thanhvu.work/`
- **THEN** trình duyệt nhận chứng chỉ hợp lệ cho `qlbh.thanhvu.work` và trang đăng nhập hiện ra

#### Scenario: Mở bằng HTTP
- **WHEN** người dùng mở `http://qlbh.thanhvu.work/`
- **THEN** nhận chuyển hướng 301 sang `https://qlbh.thanhvu.work/`

### Requirement: Định tuyến SPA, API và WebSocket trên cùng tên miền
Trên cùng tên miền, đường dẫn `/api/*` SHALL tới API, `/socket.io/*` SHALL tới API kèm nâng cấp WebSocket, file `/assets/*` SHALL trả kèm cache 1 năm `immutable` và trả 404 khi không có file, mọi đường dẫn khác SHALL trả `index.html` của SPA với `Cache-Control: no-cache`.

#### Scenario: Gọi API chưa đăng nhập
- **WHEN** gọi `GET https://qlbh.thanhvu.work/api/auth/me` không có cookie
- **THEN** nhận 401 từ API

#### Scenario: Tải lại trang ở đường dẫn sâu
- **WHEN** người dùng tải lại trang tại một đường dẫn của SPA (ví dụ `/orders`)
- **THEN** nhận `index.html` với mã 200 và SPA tự hiển thị màn hình tương ứng

#### Scenario: Realtime qua WebSocket
- **WHEN** web đã đăng nhập mở kết nối socket
- **THEN** kết nối được nâng cấp lên WebSocket qua HTTPS và nhận sự kiện `changed` khi dữ liệu đổi

### Requirement: Không lộ dịch vụ nội bộ
Stack của app MUST NOT publish cổng nào lên host. Container web SHALL chỉ được reverse proxy dùng chung truy cập qua mạng docker chung `proxy-net`; API, PostgreSQL và dịch vụ sao lưu MUST nằm trên mạng nội bộ riêng của app, và PostgreSQL MUST NOT nằm trên `proxy-net`.

#### Scenario: Kiểm tra cổng trên host
- **WHEN** liệt kê cổng mà các container của stack `qlbh` publish
- **THEN** không có cổng nào

#### Scenario: Container khác trên proxy-net
- **WHEN** một container của app khác trên `proxy-net` thử kết nối tới PostgreSQL của qlbh
- **THEN** không phân giải được tên và không kết nối được

### Requirement: Sao lưu cơ sở dữ liệu có mã hoá
Hệ thống SHALL sao lưu toàn bộ DB theo lịch (mặc định 02:00 giờ Asia/Ho_Chi_Minh hằng ngày) thành file nén và mã hoá đối xứng bằng passphrase lưu ngoài repo, giữ 30 bản mới nhất trên VPS. Khôi phục MUST hỏi xác nhận và tự sao lưu trạng thái hiện tại trước khi ghi đè.

#### Scenario: Sao lưu hằng đêm
- **WHEN** đến giờ theo lịch sao lưu
- **THEN** một file sao lưu mới đã mã hoá xuất hiện trong thư mục sao lưu và bản cũ hơn bản thứ 30 bị xoá

#### Scenario: Thử khôi phục
- **WHEN** chạy khôi phục ở chế độ thử với một file sao lưu
- **THEN** dữ liệu được nạp vào DB tạm, in số dòng từng bảng rồi xoá DB tạm, DB thật không đổi

### Requirement: Deploy có quay lui
Deploy SHALL build image từ nhánh `main` mới nhất, chỉ thay bản đang chạy khi build thành công, chờ API khoẻ (migration DB chạy xong) trước khi coi là xong, và giữ bản trước để quay lui bằng một lệnh. Quay lui MUST NOT hoàn tác migration DB.

#### Scenario: Build lỗi
- **WHEN** deploy chạy và bước build image thất bại
- **THEN** bản đang chạy vẫn phục vụ bình thường và bản trước để quay lui không bị thay

#### Scenario: Quay lui
- **WHEN** bản mới có lỗi và người vận hành chạy lệnh quay lui
- **THEN** app chạy lại image của bản trước
