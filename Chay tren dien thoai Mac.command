#!/bin/bash
# Bấm đúp file này trên macOS để mở Stock Lab trên ĐIỆN THOẠI (cùng mạng Wi-Fi).
# Cửa sổ sẽ in ra địa chỉ dạng http://192.168.x.x:8000/mobile.html — mở địa chỉ đó trên điện thoại.
# Lần đầu: nếu macOS chặn, bấm chuột phải > Mở (Open); nếu hỏi cho phép kết nối đến, chọn Cho phép.
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  python3 server.py --lan
else
  echo "Không tìm thấy python3. Cài Python 3 từ python.org rồi chạy lại."
  read -p "Nhấn Enter để đóng..."
fi
