# Stock Lab
HTML/CSS/JS thuần, không có bước build. Trả lời và chú thích mã bằng tiếng Việt.
Cấu trúc và cách tuỳ biến: README.md mục 3 và 4.

## Quy ước
- Sửa JS/CSS: đổi `?v=` của file đó trong mọi trang có nạp nó (index.html, mobile.html), nếu không điện thoại có thể vẫn chạy bản cũ.
- Thứ tự nạp `<script>` là quan trọng. File JS mới dùng chung phải thêm vào cả hai trang.
- Sửa phần dùng chung thì xem lại cả bản máy tính lẫn điện thoại.
- server.py và tools/canh_bao.py chỉ dùng thư viện chuẩn Python.
- Kho mã công khai: không ghi token, tên kênh ntfy, số lượng cổ phiếu hay khoản vay.

## Kiểm tra
- Chưa có bộ test. Chạy `node --check` cho file JS vừa sửa, rồi mở trang liên quan một lần (`python3 server.py`, cổng 8000) và xem Console.
- Không đo hiệu năng, so bản cũ/mới hay chạy lại bước đã đạt, trừ khi được yêu cầu.
- Lỗi khó tái hiện hoặc thay đổi rủi ro (công thức tín hiệu, khớp lệnh ảo, đồng bộ dữ liệu): kiểm tra kỹ đến khi chắc chắn.

## Phạm vi
- Làm đúng việc được giao. Việc khác đáng làm thì ghi ở cuối câu trả lời, không tự sửa.
