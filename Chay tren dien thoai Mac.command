#!/bin/bash
# Bấm đúp file này trên macOS để mở Stock Lab trên ĐIỆN THOẠI (cùng mạng Wi-Fi).
# Cửa sổ sẽ in ra địa chỉ dạng http://192.168.x.x:8000/mobile.html — mở địa chỉ đó trên điện thoại.
# Lần đầu: nếu macOS chặn ("unidentified developer"): Cài đặt hệ thống > Quyền riêng tư & Bảo mật > "Vẫn mở" (Open Anyway),
# hoặc trong Terminal: xattr -dr com.apple.quarantine "<thư mục Stock Lab>" && chmod +x "<thư mục Stock Lab>"/*.command nếu hỏi cho phép kết nối đến, chọn Cho phép.
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  python3 server.py --lan
else
  echo "Không tìm thấy python3. Cài Python 3 từ python.org rồi chạy lại."
  read -p "Nhấn Enter để đóng..."
fi
